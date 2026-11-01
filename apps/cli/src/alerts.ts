/**
 * Tells the person when shipLua needs them while they look elsewhere: the window title says
 * "working…", "done" or "waiting for you", and a long reply ends with the terminal bell (which
 * Windows Terminal turns into a taskbar flash). Only standard title and bell codes are used, so
 * consoles that don't know them show nothing extra.
 */

/** Replies shorter than this end quietly. */
export const LONG_REPLY_MS = 20_000;

export type AlertState = 'idle' | 'working' | 'done' | 'waiting';

export function titleFor(state: AlertState): string {
  switch (state) {
    case 'working':
      return 'shipLua · working…';
    case 'done':
      return 'shipLua · ✓ done';
    case 'waiting':
      return 'shipLua · waiting for you';
    default:
      return 'shipLua CLI';
  }
}

export interface Alerts {
  set(state: AlertState, tookMs?: number): void;
  enabled: boolean;
}

export function makeAlerts(out: { write(text: string): unknown }, enabled = true): Alerts {
  const alerts: Alerts = {
    enabled,
    set(state, tookMs = 0) {
      let text = `\x1b]0;${titleFor(state)}\x07`;
      const bell = state === 'waiting' || (state === 'done' && tookMs >= LONG_REPLY_MS);
      if (alerts.enabled && bell) text += '\x07';
      out.write(text);
    },
  };
  return alerts;
}
