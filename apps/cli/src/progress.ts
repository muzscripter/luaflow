import type { Paint } from './tui.js';

/**
 * What `shiplua update` shows while it works: one line per step, and a download bar that fills
 * in place ("Downloading 0.6.4 (1.2 MB) ▓▓▓▓▓▓░░░░ 60%"). Without a terminal the bar is printed
 * once, when the download is done, so logs stay readable.
 */

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function progressBar(fraction: number, width = 20): string {
  const filled = Math.round(Math.min(1, Math.max(0, fraction)) * width);
  return `${'▓'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

/** "Downloading 0.6.4 (1.2 MB) ▓▓▓░░ 60%"; without a known size, how much has arrived. */
export function downloadLine(version: string, received: number, total: number | null): string {
  if (!total) return `Downloading ${version}… ${formatBytes(received)}`;
  const fraction = received / total;
  return `Downloading ${version} (${formatBytes(total)}) ${progressBar(fraction)} ${Math.floor(fraction * 100)}%`;
}

/** Steps and progress of an update, as `updateCli` reports them. */
export interface UpdateReport {
  step?(text: string): void;
  progress?(received: number, total: number | null): void;
}

export interface StepOut {
  write(text: string): unknown;
}

/** Prints an update's steps; the download bar redraws in place in a terminal. */
export function stepPrinter(input: {
  out: StepOut;
  tty: boolean;
  paint: Paint;
  version: string;
  indent?: string;
  /** Gets a copy of each finished line (for the agent's repaint after a resize). */
  record?: (line: string) => void;
}): Required<UpdateReport> & { finish(): void } {
  const { out, tty, paint, version, indent = '' } = input;
  let open: string | null = null;
  let lastDrawn = 0;
  const close = () => {
    if (open === null) return;
    if (tty) out.write('\n');
    else out.write(`${open}\n`);
    input.record?.(open);
    open = null;
  };
  return {
    step(text) {
      close();
      const line = `${indent}${paint.dim(text)}`;
      out.write(`${line}\n`);
      input.record?.(line);
    },
    progress(received, total) {
      const line = `${indent}${paint.accent(downloadLine(version, received, total))}`;
      open = line;
      if (!tty) return;
      // A few redraws a second is plenty, and the last one always shows.
      const now = Date.now();
      if (now - lastDrawn < 80 && received !== total) return;
      lastDrawn = now;
      out.write(`\r\x1b[2K${line}`);
    },
    finish: close,
  };
}
