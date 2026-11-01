/**
 * The live area at the bottom of the terminal while shipLua works: an optional spinner line, the
 * rule and the status bar. Everything else is printed above it and scrolls up, so the status bar
 * stays put like in other agent CLIs. The cursor is kept at the first line of the live area, and
 * the area is redrawn with relative moves only (no saved cursor positions, which break when the
 * window scrolls on Windows consoles).
 */

export interface Out {
  write(text: string): unknown;
}

export class LiveArea {
  private shown = 0;
  private spinner: string | null = null;
  private active = false;

  constructor(
    private readonly out: Out,
    private readonly footer: () => string[],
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

  /** Redraws the footer, for example after the status changed. */
  refresh(): void {
    if (!this.active) return;
    this.erase();
    this.draw();
  }

  private erase(): void {
    if (this.shown === 0) return;
    this.out.write('\r\x1b[J');
    this.shown = 0;
  }

  private draw(): void {
    if (!this.active) return;
    const lines = [...(this.spinner === null ? [] : [this.spinner]), ...this.footer()];
    if (lines.length === 0) return;
    this.out.write(lines.join('\n'));
    // Back to the first line of the area, column 1.
    this.out.write(lines.length > 1 ? `\x1b[${lines.length - 1}A\r` : '\r');
    this.shown = lines.length;
  }
}

/** Clears the screen and scrollback and names the window, as the agent opens. */
export const OPEN_SCREEN = '\x1b]0;shipLua CLI\x07\x1b[2J\x1b[3J\x1b[H';
