import { visible, type Paint } from './tui.js';

/**
 * How answers look in the terminal: markdown tables become boxed tables that fit the width,
 * headings and **bold** turn bold, and some tool results draw themselves (show_chart as a trend
 * line per series, diagnose_game as each number against its bar). Pure: text in, lines out.
 */

const SPARK = '▁▂▃▄▅▆▇█';

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isDivider = (line: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

const inline = (text: string, paint: Paint) =>
  text
    .replace(/\*\*([^*]+)\*\*/g, (_m, inner: string) => paint.strong(inner))
    .replace(/`([^`]+)`/g, (_m, inner: string) => paint.accent(inner));

function fit(text: string, width: number): string {
  if (visible(text) <= width) return text + ' '.repeat(width - visible(text));
  // Cut on plain text; cells that need cutting lose their styling.
  const plain = text.replace(/\x1b\[[0-9;]*m/g, ''); // eslint-disable-line no-control-regex
  return `${plain.slice(0, Math.max(1, width - 1))}…`;
}

/** A boxed table; columns shrink, widest first, until it fits the terminal. */
export function tableLines(rows: string[][], width: number, paint: Paint): string[] {
  const head = rows[0];
  if (!head) return [];
  const columns = Math.max(...rows.map((row) => row.length));
  const styled = rows.map((row, r) =>
    Array.from({ length: columns }, (_, c) => {
      const text = inline(row[c] ?? '', paint);
      return r === 0 ? paint.strong(text) : text;
    }),
  );
  const widths = Array.from({ length: columns }, (_, c) =>
    Math.max(3, ...styled.map((row) => visible(row[c] ?? ''))),
  );
  const room = Math.max(columns * 4, width - 4 - (columns * 3 + 1));
  while (widths.reduce((a, b) => a + b, 0) > room) {
    const widest = widths.indexOf(Math.max(...widths));
    if ((widths[widest] ?? 0) <= 4) break;
    widths[widest] = (widths[widest] ?? 4) - 1;
  }
  const line = (left: string, mid: string, right: string) =>
    paint.dim(`${left}${widths.map((w) => '─'.repeat(w + 2)).join(mid)}${right}`);
  const numeric = (c: number) =>
    rows
      .slice(1)
      .every(
        (row) => /^[-+]?[\d.,]+\s*(%|min|s|Robux|pts?|points)?$/.test(row[c] ?? '') || !row[c],
      );
  const out = [line('┌', '┬', '┐')];
  styled.forEach((row, r) => {
    const body = row
      .map((cell, c) => {
        const w = widths[c] ?? 3;
        const fitted = fit(cell, w);
        if (numeric(c) && visible(cell) <= w) return ' '.repeat(w - visible(cell)) + cell;
        return fitted;
      })
      .join(` ${paint.dim('│')} `);
    out.push(`${paint.dim('│')} ${body} ${paint.dim('│')}`);
    if (r === 0) out.push(line('├', '┼', '┤'));
  });
  out.push(line('└', '┴', '┘'));
  return out;
}

/** The model's markdown as terminal lines. */
export function renderMarkdown(text: string, width: number, paint: Paint): string[] {
  const out: string[] = [];
  const lines = text.split('\n');
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) {
      out.push(paint.dim(`  ${line}`));
      continue;
    }
    if (isTableRow(line) && isDivider(lines[i + 1] ?? '')) {
      const rows = [cells(line)];
      i += 2;
      while (i < lines.length && isTableRow(lines[i] ?? '')) rows.push(cells(lines[i++] ?? ''));
      i -= 1;
      out.push(...tableLines(rows, width, paint));
      continue;
    }
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      out.push(paint.strong(inline(heading[1] ?? '', paint)));
      continue;
    }
    out.push(inline(line.replace(/^(\s*)[-*]\s+/, '$1• '), paint));
  }
  return out;
}

/** Values squeezed (or kept) to at most `width` marks, each the mean of its slice. */
export function sparkline(values: (number | null)[], width: number): string {
  const nums = values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  const known = nums.filter((v): v is number => v !== null);
  if (known.length === 0) return '';
  const buckets = Math.max(1, Math.min(width, nums.length));
  const means: (number | null)[] = [];
  for (let b = 0; b < buckets; b++) {
    const slice = nums
      .slice(Math.floor((b * nums.length) / buckets), Math.floor(((b + 1) * nums.length) / buckets))
      .filter((v): v is number => v !== null);
    means.push(slice.length ? slice.reduce((a, c) => a + c, 0) / slice.length : null);
  }
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  return means
    .map((v) => {
      if (v === null) return ' ';
      const at = hi === lo ? 3 : Math.round(((v - lo) / (hi - lo)) * (SPARK.length - 1));
      return SPARK[at] ?? ' ';
    })
    .join('');
}

const num = (value: number | null | undefined, unit?: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  const shown =
    Math.abs(value) >= 1000
      ? Math.round(value).toLocaleString('en-US')
      : String(Math.round(value * 100) / 100);
  if (unit === 'percent') return `${shown}%`;
  if (unit === 'share') return `${Math.round(value * 1000) / 10}%`;
  if (unit === 'robux') return `${shown} R$`;
  return shown;
};

interface ChartSeries {
  label?: string;
  total?: number | null;
  latest?: number | null;
  points?: (number | null)[];
}

/** show_chart's result as one trend line per series, with the previous period's change. */
export function chartLines(value: unknown, width: number, paint: Paint): string[] {
  if (!value || typeof value !== 'object') return [];
  const chart = value as {
    metric?: { label?: string; unit?: string };
    series?: ChartSeries[];
    previousPeriod?: ChartSeries[] | null;
    isDemo?: boolean;
  };
  const series = Array.isArray(chart.series) ? chart.series : [];
  if (series.length === 0) return [];
  const unit = chart.metric?.unit;
  const before = new Map((chart.previousPeriod ?? []).map((s) => [s.label, s.total ?? null]));
  const labelWidth = Math.min(14, Math.max(...series.map((s) => (s.label ?? '').length), 3));
  const sparkWidth = Math.max(10, Math.min(40, width - labelWidth - 30));
  const out = [
    `${paint.strong(chart.metric?.label ?? 'Chart')}${chart.isDemo ? paint.warn(' · demo data') : ''}`,
  ];
  for (const one of series.slice(0, 6)) {
    const spark = sparkline(one.points ?? [], sparkWidth);
    const prior = before.get(one.label);
    const total = one.total ?? null;
    let change = '';
    if (typeof prior === 'number' && prior !== 0 && typeof total === 'number') {
      const pct = Math.round(((total - prior) / prior) * 1000) / 10;
      change = pct >= 0 ? paint.ok(` ▲ ${pct}%`) : paint.warn(` ▼ ${Math.abs(pct)}%`);
    }
    out.push(
      `${fit(one.label ?? '', labelWidth)}  ${paint.accent(spark.padEnd(sparkWidth))}  ${paint.dim('now')} ${num(one.latest, unit)}${change}`,
    );
  }
  return out;
}

interface Reading {
  label?: string;
  shown?: string;
  bar?: { shown?: string } | null;
  verdict?: string;
  gap?: { relative?: number } | null;
}

/** diagnose_game's readings as a table: each number, its bar, and how far off it is. */
export function diagnosisLines(value: unknown, width: number, paint: Paint): string[] {
  if (!value || typeof value !== 'object') return [];
  const result = value as { readings?: Reading[]; game?: { isMock?: boolean } };
  const readings = Array.isArray(result.readings) ? result.readings : [];
  if (readings.length === 0) return [];
  const rows = [['Number', 'Now', 'Bar', 'Gap']];
  for (const r of readings) {
    const rel = r.gap?.relative;
    const pct = typeof rel === 'number' ? `${Math.round(rel * 100)}%` : '';
    const gap =
      r.verdict === 'below_bar'
        ? paint.warn(`${meter(rel ?? 0)} ${pct} off`)
        : r.verdict === 'meets_bar'
          ? paint.ok('meets it')
          : paint.dim('no bar');
    rows.push([r.label ?? '', r.shown ?? '', r.bar?.shown ?? '–', gap]);
  }
  const lines = tableLines(rows, width, paint);
  return result.game?.isMock ? [paint.warn('Demo data'), ...lines] : lines;
}

/** A five-block meter of how far below the bar (0 to 100% short). */
function meter(relative: number): string {
  const filled = Math.max(1, Math.min(5, Math.round(relative * 5)));
  return '■'.repeat(filled) + '□'.repeat(5 - filled);
}

/** Tool results that draw something in the terminal, by tool name. */
export function toolPicture(name: string, value: unknown, width: number, paint: Paint): string[] {
  if (name === 'show_chart') return chartLines(value, width, paint);
  if (name === 'diagnose_game') return diagnosisLines(value, width, paint);
  return [];
}
