/** Splits pasted text or an exported file into separate pieces of feedback. */

const MIN = 3;
const MAX = 2000;
const TEXT_COLUMNS = [
  'feedback',
  'message',
  'comment',
  'comments',
  'text',
  'body',
  'content',
  'review',
];
const DATE_COLUMNS = ['date', 'timestamp', 'created', 'created_at', 'time', 'submitted'];

function clean(text: string): string | null {
  const value = text.replace(/\s+/g, ' ').trim();
  if (value.length < MIN) {
    return null;
  }
  return value.length > MAX ? value.slice(0, MAX) : value;
}

/**
 * Pasted text: blank lines separate entries when there are any, otherwise each line is one.
 * That keeps multi-line Discord messages together when people paste them with gaps.
 */
export function splitPasted(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  const blocks = /\n\s*\n/.test(normalized) ? normalized.split(/\n\s*\n/) : normalized.split('\n');
  return blocks.map(clean).filter((value): value is string => value !== null);
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function toIsoDate(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * A CSV with a header picks the feedback column by name (feedback, message, comment...) and a
 * date column when there is one; without a known header, the longest column is used.
 */
export function splitCsv(text: string): { body: string; receivedOn: string | null }[] {
  const rows = parseCsv(text);
  const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  let textIndex = header.findIndex((cell) => TEXT_COLUMNS.includes(cell));
  const dateIndex = header.findIndex((cell) => DATE_COLUMNS.includes(cell));
  let body = rows;
  if (textIndex >= 0) {
    body = rows.slice(1);
  } else {
    const widths = header.map((_, column) =>
      rows.reduce((sum, r) => sum + (r[column]?.length ?? 0), 0),
    );
    textIndex = widths.indexOf(Math.max(...widths, 0));
  }
  return body.flatMap((r) => {
    const value = clean(r[textIndex] ?? '');
    return value
      ? [{ body: value, receivedOn: dateIndex >= 0 ? toIsoDate(r[dateIndex]) : null }]
      : [];
  });
}
