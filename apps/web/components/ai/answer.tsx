'use client';

import type {
  AgentToneDto,
  CitedSourceDto,
  ConversationRunDto,
  DocLinkDto,
} from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { DocCard } from '@/components/library/doc-card';
import { AnswerMarkdown, chartSlots } from './answer-markdown';
import { KIND_LABEL, sourceHref } from './citation-meta';
import { friendlyAnswerText } from './friendly-answer';
import { InlineCitation } from './inline-citation';

export { sourceHref, KIND_LABEL, friendlyAnswerText };

/**
 * An answer's text as GitHub-flavoured markdown with citations and inline chart blocks.
 */
export function AnswerText({
  text,
  sources,
  run = null,
  answerStyle = null,
}: {
  text: string;
  sources: (CitedSourceDto | null)[] | null;
  run?: ConversationRunDto | null;
  /** When Understanding or Learning, raw playbook:ids become readable titles. */
  answerStyle?: AgentToneDto | null;
}) {
  const display = friendlyAnswerText(text, sources, answerStyle);
  return <AnswerMarkdown text={display} sources={sources} charts={chartSlots(run)} />;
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
      {real.map(({ source, index }) => (
        <li key={source.ref} className="min-w-0 max-w-full">
          <InlineCitation
            index={index + 1}
            kind={KIND_LABEL[source.kind] ?? 'Source'}
            label={source.label}
            href={sourceHref(source, href)}
            expanded
          />
        </li>
      ))}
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
