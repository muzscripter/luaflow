import Link from 'next/link';
import { createElement, type ReactNode } from 'react';
import { Callout } from '@/components/site/prose';

/**
 * Small MDX-compatible renderer for Learn lessons: headings, paragraphs, lists, tables, links,
 * inline code, and `<Callout title="…">…</Callout>`. Enough for the course files; not a full MDX
 * runtime.
 */
export function renderLearnMdx(source: string): ReactNode[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const nodes: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.startsWith('<Callout')) {
      const { node, next } = readCallout(lines, i, key++);
      nodes.push(node);
      i = next;
      continue;
    }

    if (line.startsWith('|')) {
      const { node, next } = readTable(lines, i, key++);
      nodes.push(node);
      i = next;
      continue;
    }

    if (/^##\s+/.test(line)) {
      nodes.push(
        createElement(
          'h2',
          { key: key++, id: slugify(line.slice(2)) },
          inline(line.slice(2).trim()),
        ),
      );
      i += 1;
      continue;
    }
    if (/^###\s+/.test(line)) {
      nodes.push(
        createElement(
          'h3',
          { key: key++, id: slugify(line.slice(3)) },
          inline(line.slice(3).trim()),
        ),
      );
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i] ?? '')) {
        items.push(
          createElement(
            'li',
            { key: items.length },
            inline((lines[i] ?? '').replace(/^[-*]\s+/, '')),
          ),
        );
        i += 1;
      }
      nodes.push(createElement('ul', { key: key++ }, items));
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? '')) {
        items.push(
          createElement(
            'li',
            { key: items.length },
            inline((lines[i] ?? '').replace(/^\d+\.\s+/, '')),
          ),
        );
        i += 1;
      }
      nodes.push(createElement('ol', { key: key++ }, items));
      continue;
    }

    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() &&
      !/^(##|###|[-*] |\d+\. |\||<Callout)/.test(lines[i] ?? '')
    ) {
      para.push(lines[i] ?? '');
      i += 1;
    }
    nodes.push(createElement('p', { key: key++ }, inline(para.join(' '))));
  }

  return nodes;
}

function readCallout(
  lines: string[],
  start: number,
  key: number,
): { node: ReactNode; next: number } {
  const open = lines[start] ?? '';
  const titleMatch = open.match(/title="([^"]+)"/);
  const title = titleMatch?.[1] ?? 'Note';
  const body: string[] = [];
  let i = start + 1;
  while (i < lines.length && !(lines[i] ?? '').includes('</Callout>')) {
    body.push(lines[i] ?? '');
    i += 1;
  }
  return {
    node: (
      <Callout key={key} title={title}>
        {body.join('\n').trim() ? <p>{inline(body.join(' ').trim())}</p> : null}
      </Callout>
    ),
    next: i + 1,
  };
}

function readTable(lines: string[], start: number, key: number): { node: ReactNode; next: number } {
  const rows: string[][] = [];
  let i = start;
  while (i < lines.length && (lines[i] ?? '').startsWith('|')) {
    const row = lines[i] ?? '';
    if (!/^\|\s*-+/.test(row)) {
      rows.push(
        row
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim()),
      );
    }
    i += 1;
  }
  const [head, ...body] = rows;
  return {
    node: (
      <div key={key} className="my-4 overflow-x-auto">
        <table className="w-full min-w-[20rem] border-collapse text-left text-sm">
          {head ? (
            <thead>
              <tr className="border-b border-line">
                {head.map((cell) => (
                  <th key={cell} className="px-2 py-1.5 font-medium text-fg">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {body.map((row) => (
              <tr key={row.join('|')} className="border-b border-line/60">
                {row.map((cell, idx) => (
                  <td key={`${idx}-${cell}`} className="px-2 py-1.5 text-fg-2">
                    {inline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
    next: i,
  };
}

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0] ?? '';
    if (token.startsWith('**')) {
      parts.push(<strong key={k++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        parts.push(
          <Link key={k++} href={m[2] ?? '#'}>
            {m[1]}
          </Link>,
        );
      } else parts.push(token);
    } else if (token.startsWith('`')) {
      parts.push(<code key={k++}>{token.slice(1, -1)}</code>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
