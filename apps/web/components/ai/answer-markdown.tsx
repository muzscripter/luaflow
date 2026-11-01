'use client';

import {
  ShowChartSchema,
  chartQuery,
  type CitedSourceDto,
  type ConversationRunDto,
} from '@luaflow/contracts';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { QueryChart } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { exploreHref } from '@/lib/analytics';
import { KIND_LABEL, sourceHref } from './citation-meta';
import { InlineCitation } from './inline-citation';

type ChartSlot = {
  key: number;
  chart: ReturnType<typeof ShowChartSchema.parse>;
  query: ReturnType<typeof chartQuery>;
};

/** Collect successful show_chart steps from a run, in call order. */
export function chartSlots(run: ConversationRunDto | null): ChartSlot[] {
  if (!run) return [];
  return run.steps
    .filter(
      (step) => step.toolName === 'show_chart' && step.decision === 'ALLOWED' && !step.isError,
    )
    .flatMap((step) => {
      const parsed = ShowChartSchema.safeParse(step.inputSummary ?? {});
      if (!parsed.success) return [];
      return [
        {
          key: step.index,
          chart: parsed.data,
          query: chartQuery(parsed.data, new Date(step.createdAt)),
        },
      ];
    })
    .slice(0, 3);
}

/** Inline text with bold, italic, code, and [n] citations. */
function Inline({
  text,
  sources,
  href,
}: {
  text: string;
  sources: (CitedSourceDto | null)[] | null;
  href: (path?: string) => string;
}) {
  const parts = text.split(/(\[\d{1,2}\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, index) => {
        if (!part) return null;
        const cite = /^\[(\d{1,2})\]$/.exec(part);
        if (cite) {
          const number = Number(cite[1]);
          const source = sources?.[number - 1];
          if (!sources || source === undefined) {
            return <Fragment key={index}>{part}</Fragment>;
          }
          return (
            <InlineCitation
              key={index}
              index={number}
              kind={source ? (KIND_LABEL[source.kind] ?? 'Source') : 'Unverified'}
              label={source ? source.label : 'The assistant named a source it did not read.'}
              href={source ? sourceHref(source, href) : undefined}
              className="mx-0.5"
            />
          );
        }
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={index} className="font-medium text-fg">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('*') && part.endsWith('*')) {
          return <em key={index}>{part.slice(1, -1)}</em>;
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code key={index} className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[0.85em]">
              {part.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}

function ChartInline({ slot }: { slot: ChartSlot }) {
  const { href } = useOrg();
  return (
    <div className="my-3">
      <QueryChart
        projectId={slot.chart.projectId}
        query={slot.query}
        height={180}
        {...(slot.chart.title ? { title: slot.chart.title } : {})}
        actions={
          <Button asChild size="sm" variant="ghost">
            <Link
              href={exploreHref(href(`/experiences/${slot.chart.projectId}`), {
                metric: slot.query.metric,
                from: slot.query.from,
                to: slot.query.to,
              })}
            >
              Open in Explore
              <ArrowUpRight aria-hidden />
            </Link>
          </Button>
        }
      />
    </div>
  );
}

function parseTable(rows: string[]): string[][] | null {
  if (rows.length < 2) return null;
  const cells = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  const header = cells(rows[0]!);
  const sep = rows[1]!;
  if (!/^\|?[\s:|-]+\|?$/.test(sep)) return null;
  return [header, ...rows.slice(2).map(cells)];
}

/**
 * Renders an assistant answer as GitHub-flavoured markdown: headings, lists, pipe tables,
 * fenced code, and ```chart N``` blocks that redraw the Nth show_chart result inline.
 */
/** Splits an answer at its "## Details" line: the short answer, and what the app folds away. */
export function splitDetails(text: string): { head: string; details: string | null } {
  const match = /^#{2,3}\s+Details\s*$/im.exec(text);
  if (!match) return { head: text, details: null };
  const details = text.slice(match.index + match[0].length).trim();
  return { head: text.slice(0, match.index).trimEnd(), details: details || null };
}

export function AnswerMarkdown({
  text,
  sources,
  charts,
}: {
  text: string;
  sources: (CitedSourceDto | null)[] | null;
  charts: ChartSlot[];
}) {
  const { head, details } = splitDetails(text);
  if (!details) return <MarkdownBlocks text={text} sources={sources} charts={charts} />;
  // Charts placed in the details stay there; the rest show with the short answer.
  const inDetails = new Set(
    [...details.matchAll(/```chart\s*\n\s*(\d+)/g)].flatMap((m) => {
      const slot = charts[Number(m[1]) - 1];
      return slot ? [slot.key] : [];
    }),
  );
  return (
    <div>
      <MarkdownBlocks text={head} sources={sources} charts={charts} hideLeftover={inDetails} />
      <details className="group mt-2">
        <summary className="cursor-pointer text-xs text-fg-3 hover:text-fg-2">Show details</summary>
        <div className="mt-1">
          <MarkdownBlocks text={details} sources={sources} charts={charts} hideLeftover="all" />
        </div>
      </details>
    </div>
  );
}

function MarkdownBlocks({
  text,
  sources,
  charts,
  hideLeftover,
}: {
  text: string;
  sources: (CitedSourceDto | null)[] | null;
  charts: ChartSlot[];
  /** Charts not to repeat at the end: "all", or these keys. */
  hideLeftover?: 'all' | Set<number>;
}) {
  const { href } = useOrg();
  const usedCharts = new Set<number>();
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const pushParagraph = (buf: string[]) => {
    const body = buf.join('\n').trim();
    if (!body) return;
    blocks.push(
      <p key={key++} className="text-sm leading-6 text-fg">
        <Inline text={body} sources={sources} href={href} />
      </p>,
    );
  };

  while (i < lines.length) {
    const line = lines[i] ?? '';

    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const lang = fence[1] ?? '';
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i] ?? '')) {
        body.push(lines[i]!);
        i += 1;
      }
      i += 1;
      if (lang === 'chart') {
        const index = Number((body[0] ?? '').trim());
        const slot = Number.isFinite(index) && index >= 1 ? charts[index - 1] : undefined;
        if (slot) {
          usedCharts.add(slot.key);
          blocks.push(<ChartInline key={key++} slot={slot} />);
        }
      } else {
        blocks.push(
          <pre
            key={key++}
            className="overflow-x-auto rounded-md bg-surface-3 px-3 py-2 font-mono text-xs text-fg-2 hairline"
          >
            <code>{body.join('\n')}</code>
          </pre>,
        );
      }
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      const Tag = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4';
      const size =
        level === 1
          ? 'text-base font-semibold'
          : level === 2
            ? 'text-sm font-semibold'
            : 'text-sm font-medium';
      blocks.push(
        <Tag key={key++} className={`mt-3 mb-1 text-fg ${size}`}>
          <Inline text={heading[2]!} sources={sources} href={href} />
        </Tag>,
      );
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|?$/.test(lines[i + 1] ?? '')) {
      const tableLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').includes('|')) {
        tableLines.push(lines[i]!);
        i += 1;
      }
      const table = parseTable(tableLines);
      if (table) {
        const [header, ...rows] = table;
        blocks.push(
          <div key={key++} className="my-2 overflow-x-auto">
            <table className="w-full min-w-[16rem] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line">
                  {header!.map((cell, c) => (
                    <th key={c} className="px-2 py-1.5 font-medium text-fg-2">
                      <Inline text={cell} sources={sources} href={href} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r} className="border-b border-line/60">
                    {row.map((cell, c) => (
                      <td key={c} className="px-2 py-1.5 tabular-nums text-fg">
                        <Inline text={cell} sources={sources} href={href} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }
      i -= tableLines.length;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="my-1 list-disc space-y-0.5 pl-5 text-sm text-fg">
          {items.map((item, n) => (
            <li key={n}>
              <Inline text={item} sources={sources} href={href} />
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="my-1 list-decimal space-y-0.5 pl-5 text-sm text-fg">
          {items.map((item, n) => (
            <li key={n}>
              <Inline text={item} sources={sources} href={href} />
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const buf: string[] = [];
    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (!next.trim()) break;
      if (/^(#{1,3})\s+/.test(next)) break;
      if (/^```/.test(next)) break;
      if (/^\s*[-*]\s+/.test(next)) break;
      if (/^\s*\d+\.\s+/.test(next)) break;
      if (next.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|?$/.test(lines[i + 1] ?? ''))
        break;
      buf.push(next);
      i += 1;
    }
    pushParagraph(buf);
  }

  const leftover =
    hideLeftover === 'all'
      ? []
      : charts.filter((slot) => !usedCharts.has(slot.key) && !hideLeftover?.has(slot.key));
  return (
    <div className="space-y-1.5">
      {blocks}
      {leftover.map((slot) => (
        <ChartInline key={`leftover-${slot.key}`} slot={slot} />
      ))}
    </div>
  );
}
