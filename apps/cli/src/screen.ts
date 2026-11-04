/**
 * The live area at the bottom of the terminal while shipLua works: an optional spinner line, the
 * rule and the status bar. Everything else is printed above it and scrolls up, so the status bar
 * stays put like in other agent CLIs. The cursor is kept at the first line of the live area, and
 * the area is redrawn with relative moves only (no saved cursor positions, which break when the
 * window scrolls on Windows consoles).
 */

import { clip, visible, wrapText } from './tui.js';

export interface Out {
  write(text: string): unknown;
}

export class LiveArea {
  private shown = 0;
  private spinner: string | null = null;
  /** The answer as it streams in, above the spinner; replaced by the finished answer. */
  private preview: string[] = [];
  private active = false;

  constructor(
    private readonly out: Out,
    private readonly footer: () => string[],
    /** Lines are cut to this width so none wraps (a wrapped line breaks the relative moves). */
    private readonly width: () => number = () => Number.POSITIVE_INFINITY,
  ) {}

  /** Starts showing the live area under whatever comes next. */
  start(): void {
    this.active = true;
    this.draw();
  }

  /** Removes the live area (before a question, or at the end of a reply). */
  stop(): void {
    this.erase();
    this.spinner = null;
    this.preview = [];
    this.active = false;
  }

  get running(): boolean {
    return this.active;
  }

  /** Prints lines above the live area. */
  print(text: string): void {
    if (!this.active) {
      this.out.write(`${text}\n`);
      return;
    }
    this.erase();
    this.out.write(`${text}\n`);
    this.draw();
  }

  /** Sets or clears the spinner line at the top of the live area. */
  setSpinner(line: string | null): void {
    this.spinner = line;
    if (!this.active) return;
    this.erase();
    this.draw();
  }

  /** Sets the streamed-answer lines shown above the spinner ([] clears them). */
  setPreview(lines: string[]): void {
    this.preview = lines;
    if (!this.active) return;
    this.erase();
    this.draw();
  }

  /** Redraws the footer, for example after the status changed. */
  refresh(): void {
    if (!this.active) return;
    this.erase();
    this.draw();
  }

  /** Draws the area again on a screen that was just cleared (after a resize). */
  redrawFresh(): void {
    this.shown = 0;
    this.draw();
  }

  private erase(): void {
    if (this.shown === 0) return;
    this.out.write('\r\x1b[J');
    this.shown = 0;
  }

  private draw(): void {
    if (!this.active) return;
    const width = this.width();
    const lines = [
      ...this.preview,
      ...(this.spinner === null ? [] : [this.spinner]),
      ...this.footer(),
    ].map((line) => (visible(line) > width ? clip(line, width) : line));
    if (lines.length === 0) return;
    this.out.write(lines.join('\n'));
    // Back to the first line of the area, column 1.
    this.out.write(lines.length > 1 ? `\x1b[${lines.length - 1}A\r` : '\r');
    this.shown = lines.length;
  }
}

/** Clears the screen and scrollback and names the window, as the agent opens. */
export const OPEN_SCREEN = '\x1b]0;shipLua CLI\x07\x1b[2J\x1b[3J\x1b[H';

/** Clears the screen and scrollback, cursor home: the start of a repaint. */
export const CLEAR_SCREEN = '\x1b[2J\x1b[3J\x1b[H';

/** A line of the conversation, or one drawn for the width at the time (a sent message, a reply). */
export type Entry = string | ((width: number) => string);

/**
 * Everything printed above the prompt box, kept so the screen can be repainted after a resize.
 * Terminals reflow (or don't) old lines in their own ways and move the cursor while they do, so
 * redrawing from the cursor leaves a second box behind; clearing and repainting does not.
 */
export class Transcript {
  private entries: Entry[] = [];

  constructor(private readonly limit = 2_000) {}

  add(entry: Entry): void {
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit);
  }

  get size(): number {
    return this.entries.length;
  }

  /** The text to print after clearing the screen, each entry wrapped to the new width. */
  render(width: number): string {
    return this.entries
      .map((entry) => `${wrapText(typeof entry === 'string' ? entry : entry(width), width)}\n`)
      .join('');
  }
}
