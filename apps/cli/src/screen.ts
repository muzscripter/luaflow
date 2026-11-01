import { visible } from './tui.js';

/**
 * The agent's full-window layout: the conversation scrolls in the top part of the window and the
 * prompt box stays pinned to the bottom, like other agent CLIs. From the bottom up: the status
 * bar, a rule, the input line, a rule, the "/" menu while it is open, and the spinner while
 * shipLua works.
 *
 * The top part is a terminal scroll region (DECSTBM), so new lines push older ones up and into
 * the scrollback while the bottom rows never move. Every draw uses absolute row numbers, never
 * saved cursor positions, which go stale when a Windows console scrolls.
 */

export interface Out {
  write(text: string): unknown;
}

export interface Size {
  rows: number;
  cols: number;
}

export interface Bottom {
  /** The spinner line while shipLua works, or null. */
  spinner: string | null;
  /** The "/" menu rows while it is open. */
  menu: string[];
  rule: string;
  /** What the input row shows when nothing is being asked. */
  idle: string;
  status: string;
}

/** Clears the screen and scrollback and names the window, as the agent opens. */
export const OPEN_SCREEN = '\x1b]0;shipLua CLI\x07\x1b[2J\x1b[3J\x1b[H';

const MIN_CHAT_ROWS = 3;

export class Screen {
  /** The row the next conversation line goes on (1-based). */
  private outRow = 1;
  /** Last row of the scroll region. */
  private bottom = 0;
  private asking = false;
  private column: () => number = () => 0;
  private opened = false;

  constructor(
    private readonly out: Out,
    private readonly size: () => Size,
    private readonly parts: () => Bottom,
  ) {}

  /** Clears the window and sets up the layout. */
  open(): void {
    this.out.write(OPEN_SCREEN);
    this.opened = true;
    this.outRow = 1;
    this.layout();
  }

  /** Puts the terminal back as it was: whole-window scrolling, cursor under everything. */
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    const { rows } = this.size();
    this.out.write(`\x1b[r\x1b[${rows};1H\r\n`);
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** The row readline's input sits on. */
  inputRow(): number {
    return this.size().rows - 2;
  }

  /** Lines into the conversation; long lines wrap and the oldest scroll away. */
  print(text: string): void {
    if (!this.opened) {
      this.out.write(`${text}\n`);
      return;
    }
    const { cols } = this.size();
    const lines = text.split('\n');
    const rows = lines.reduce(
      (sum, line) => sum + Math.max(1, Math.ceil(visible(line) / Math.max(1, cols))),
      0,
    );
    this.out.write(`\x1b[${this.outRow};1H${lines.join('\r\n')}\r\n`);
    this.outRow = Math.min(this.outRow + rows, this.bottom);
    this.park();
  }

  /** Readline is about to ask: clear the input row and put the cursor at its start. */
  beginAsk(column: () => number): void {
    this.asking = true;
    this.column = column;
    if (!this.opened) return;
    this.layout();
    this.out.write(`\x1b[${this.inputRow()};1H\x1b[2K`);
  }

  endAsk(): void {
    this.asking = false;
    this.column = () => 0;
    if (this.opened) this.layout();
  }

  /**
   * Redraws the bottom rows. When they grow (the menu opens, the spinner appears), the
   * conversation scrolls up just enough that nothing is drawn over.
   */
  layout(): void {
    if (!this.opened) return;
    const { rows } = this.size();
    const parts = this.parts();
    const above = [...(parts.spinner === null ? [] : [parts.spinner]), ...parts.menu];
    const height = above.length + 4;
    const oldBottom = this.bottom || rows - height;
    const bottom = Math.max(MIN_CHAT_ROWS, rows - height);
    let draw = '';
    // Content runs to outRow - 1; push it up if the new bottom would cover it.
    const covered = this.outRow - 1 - bottom;
    if (covered > 0 && oldBottom > 0) {
      draw += `\x1b[1;${oldBottom}r\x1b[${oldBottom};1H${'\n'.repeat(covered)}`;
      this.outRow -= covered;
    }
    draw += `\x1b[1;${bottom}r`;
    // Rows the conversation got back when the bottom shrank start empty.
    for (let row = Math.min(oldBottom, bottom) + 1; row <= Math.max(oldBottom, bottom); row++) {
      if (row >= this.outRow) draw += `\x1b[${row};1H\x1b[2K`;
    }
    this.bottom = bottom;
    this.outRow = Math.min(this.outRow, bottom);
    const lines = [...above, parts.rule, this.asking ? null : parts.idle, parts.rule, parts.status];
    let row = rows - lines.length + 1;
    for (const line of lines) {
      if (line !== null) draw += `\x1b[${row};1H\x1b[2K${line}`;
      row++;
    }
    this.out.write(draw);
    this.park();
  }

  /** The cursor waits on the input row: after the typed text while asking. */
  private park(): void {
    const column = this.asking ? this.column() + 1 : 1;
    this.out.write(`\x1b[${this.inputRow()};${column}H`);
  }
}
