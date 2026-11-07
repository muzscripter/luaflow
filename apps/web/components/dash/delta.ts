/** Pure helpers for period-over-period change. A delta is a fraction: 0.12 means up 12%. */

export type Better = 'higher' | 'lower' | 'neither';
export type DeltaTone = 'ok' | 'danger' | 'neutral';

/** What a change chip says when there is not yet a full earlier period to compare with. */
export const NEEDS_DATA_TEXT = 'Needs a week of data';

/** Below this absolute change a delta reads as flat. */
export const FLAT_BELOW = 0.0005;

/** The change from `previous` to `current`, or null when there is no honest base to compare. */
export function computeDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  if (current === null || current === undefined || previous === null || previous === undefined) {
    return null;
  }
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) {
    return null;
  }
  return (current - previous) / Math.abs(previous);
}

function percent(value: number, digits: number): string {
  const abs = Math.abs(value * 100);
  const places = abs >= 10 ? Math.min(digits, 0) : digits;
  return `${abs.toLocaleString('en-US', { maximumFractionDigits: places })}%`;
}

/** "+12%", "−3.4%" (true minus sign), or "0%" when flat. */
export function formatDelta(value: number, digits = 1): string {
  if (Math.abs(value) < FLAT_BELOW) {
    return '0%';
  }
  return `${value > 0 ? '+' : '−'}${percent(value, digits)}`;
}

export function deltaDirection(value: number): 'up' | 'down' | 'flat' {
  if (Math.abs(value) < FLAT_BELOW) {
    return 'flat';
  }
  return value > 0 ? 'up' : 'down';
}

/** Green when the change goes the good way, red when it goes the bad way, grey otherwise. */
export function deltaTone(value: number, better: Better = 'higher'): DeltaTone {
  const direction = deltaDirection(value);
  if (direction === 'flat' || better === 'neither') {
    return 'neutral';
  }
  return (direction === 'up') === (better === 'higher') ? 'ok' : 'danger';
}

/** Screen-reader text, e.g. "up 12% vs prior 7 days". */
export function deltaLabel(value: number, period?: string, digits = 1): string {
  const direction = deltaDirection(value);
  const vs = period ? ` vs ${period}` : '';
  if (direction === 'flat') {
    return `no change${vs}`;
  }
  return `${direction} ${percent(value, digits)}${vs}`;
}
