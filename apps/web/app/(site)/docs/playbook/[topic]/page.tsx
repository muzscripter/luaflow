import {
  PLAYBOOK_NOTE,
  PLAYBOOK_TOPICS,
  entriesForTopic,
  playbookTopic,
  type PlaybookTopicId,
} from '@luaflow/playbook';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PityCalculator } from '@/components/playbook/pity-calculator';
import { PlaybookEntryList } from '@/components/playbook/entry-list';
import { PriceLadderChecker } from '@/components/playbook/price-ladder';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export function generateStaticParams() {
  return PLAYBOOK_TOPICS.map((topic) => ({ topic: topic.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ topic: string }>;
}): Promise<Metadata> {
  const topic = playbookTopic((await params).topic);
  return { title: topic ? `${topic.title} · Playbook` : 'Playbook' };
}

/** Interactive helpers shown under the chapter they belong to. */
const TOOLS: Partial<Record<PlaybookTopicId, () => React.ReactNode>> = {
  rng: () => <PityCalculator />,
  monetization: () => <PriceLadderChecker />,
};

export default async function PlaybookTopicPage({
  params,
}: {
  params: Promise<{ topic: string }>;
}) {
  const topic = playbookTopic((await params).topic);
  if (!topic) notFound();
  const index = PLAYBOOK_TOPICS.findIndex((t) => t.id === topic.id);
  const next = PLAYBOOK_TOPICS[index + 1];
  const Tool = TOOLS[topic.id];
  return (
    <>
      <PageHeader eyebrow="Game design playbook" title={topic.title} lead={topic.summary} />
      {Tool ? <div className="mt-10">{Tool()}</div> : null}
      <PlaybookEntryList entries={entriesForTopic(topic.id)} />
      <Prose className="mt-10">
        <Callout title="Guidance, not data">{PLAYBOOK_NOTE}</Callout>
        <p>
          {next ? (
            <>
              Next: <Link href={`/docs/playbook/${next.id}`}>{next.title}</Link>
            </>
          ) : (
            <Link href="/docs/playbook">Back to the playbook overview</Link>
          )}
        </p>
      </Prose>
    </>
  );
}
