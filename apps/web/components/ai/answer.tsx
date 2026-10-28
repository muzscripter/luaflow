'use client';

import type { CitedSourceDto, DocLinkDto } from '@luaflow/contracts';
import Link from 'next/link';
import { Fragment } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DocCard } from '@/components/library/doc-card';
import { InlineCitation } from './inline-citation';

const KIND_LABEL: Record<CitedSourceDto['kind'], string> = {
  task: 'Task',
  release: 'Update',
  event: 'LiveOps event',
  finding: 'code review finding',
  experience: 'Experience',
  metric: 'Roblox metric',
  playbook: 'Playbook idea',
  doc: 'Doc',
};

/** Where a cited record opens. Targets come from ShipLua's own records, never from model text. */
export function sourceHref(
  source: CitedSourceDto,
  href: (path?: string) => string,
): string | undefined {
  const t = source.target;
  const str = (value: unknown) => (typeof value === 'string' ? encodeURIComponent(value) : null);
  switch (source.kind) {
    case 'task':
      return typeof t.number === 'number' ? href(`/tasks?task=${t.number}`) : undefined;
    case 'release':
      return str(t.id) ? href(`/updates/${str(t.id)}`) : undefined;
    case 'event':
      return str(t.id) ? href(`/liveops/${str(t.id)}`) : undefined;
    case 'finding':
      return str(t.projectId) ? href(`/experiences/${str(t.projectId)}/reviews`) : undefined;
    case 'experience':
      return str(t.id) ? href(`/experiences/${str(t.id)}`) : undefined;
    case 'metric': {
      const project = str(t.projectId);
      const metric = str(t.metric);
      return project
        ? href(`/experiences/${project}${metric ? `?metric=${metric}` : ''}`)
        : undefined;
    }
    case 'doc':
      return str(t.id) ? href(`/library/docs/${str(t.id)}`) : undefined;
    case 'playbook':
      // Background design guidance: shown as a label, with nothing to open.
      return undefined;
  }
}

/**
 * An answer's text with its [1], [2] markers turned into citations. A marker the run could not
 * back with a record it read is shown as unverified instead of as a link.
 */
export function AnswerText({
  text,
  sources,
}: {
  text: string;
  sources: (CitedSourceDto | null)[] | null;
}) {
  const { href } = useOrg();
  const parts = text.split(/(\[\d{1,2}\])/g);
  return (
    <p className="text-sm leading-6 whitespace-pre-wrap text-fg">
      {parts.map((part, index) => {
        const match = /^\[(\d{1,2})\]$/.exec(part);
        if (!match) return <Fragment key={index}>{part}</Fragment>;
        const number = Number(match[1]);
        const source = sources?.[number - 1];
        if (!sources || source === undefined) return <Fragment key={index}>{part}</Fragment>;
        return (
          <InlineCitation
            key={index}
            index={number}
            kind={source ? KIND_LABEL[source.kind] : 'Unverified'}
            label={source ? source.label : 'The assistant named a source it did not read.'}
            href={source ? sourceHref(source, href) : undefined}
            className="mx-0.5"
          />
        );
      })}
    </p>
  );
}

/** The records an answer cited, listed under it so they can be opened without hunting. */
export function SourceList({ sources }: { sources: (CitedSourceDto | null)[] | null }) {
  const { href } = useOrg();
  const real = (sources ?? [])
    .map((source, index) => ({ source, index }))
    .filter((item): item is { source: CitedSourceDto; index: number } => item.source !== null);
  if (real.length === 0) return null;
  return (
    <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-fg-3">
      {real.map(({ source, index }) => {
        const target = sourceHref(source, href);
        const body = (
          <>
            <span className="font-mono text-fg-4">{index + 1}</span> {source.label}
          </>
        );
        return (
          <li key={source.ref} className="max-w-64 truncate">
            {target ? (
              <Link href={target} className="hover:text-fg-2 hover:underline">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Docs the answer saved to the Library, as cards that open them. */
export function AnswerDocs({ docs }: { docs: DocLinkDto[] }) {
  if (docs.length === 0) return null;
  return (
    <div className="mt-3 grid gap-2" aria-label="Docs saved by this answer">
      {docs.map((doc) => (
        <DocCard key={doc.id} doc={doc} note="Saved to the Library" />
      ))}
    </div>
  );
}
