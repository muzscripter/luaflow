import { CHANGELOG, type ChangeTag } from '@luaflow/contracts';
import { Rss } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/site/prose';
import { cn } from '@/lib/cn';

export const metadata: Metadata = {
  title: 'Changelog',
  description: 'What changed in ShipLua, release by release.',
  alternates: { types: { 'application/rss+xml': '/changelog/rss.xml' } },
};

const TAG_LABEL: Record<ChangeTag, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };
const TAG_STYLE: Record<ChangeTag, string> = {
  new: 'text-accent',
  improved: 'text-fg-2',
  fixed: 'text-ok',
};

const day = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Changelog"
        title="What's new in ShipLua"
        lead="Every change that reaches the live site, newest first."
      />
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-fg-3">
        <a href="/changelog/rss.xml" className="inline-flex items-center gap-1.5 hover:text-fg">
          <Rss className="size-3.5" aria-hidden />
          RSS feed
        </a>
        <Link href="/status" className="hover:text-fg">
          Status and known issues
        </Link>
      </div>
      <ol className="mt-14 space-y-14">
        {CHANGELOG.map((entry) => (
          <li
            key={entry.id}
            id={entry.id}
            className="grid scroll-mt-24 gap-4 md:grid-cols-[180px_minmax(0,1fr)] md:gap-10"
          >
            <time dateTime={entry.date} className="text-sm text-fg-3 md:pt-1">
              {day.format(new Date(`${entry.date}T00:00:00Z`))}
            </time>
            <article className="max-w-2xl">
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-fg">
                <a href={`#${entry.id}`} className="hover:underline hover:underline-offset-4">
                  {entry.title}
                </a>
              </h2>
              <p className="mt-2 text-[15px] leading-7 text-fg-2">{entry.summary}</p>
              <ul className="mt-5 space-y-2.5 rounded-xl bg-surface p-5 hairline">
                {entry.changes.map((change) => (
                  <li key={change.text} className="flex gap-3 text-sm leading-6 text-fg-2">
                    <span
                      className={cn(
                        'w-16 shrink-0 text-xs leading-6 font-medium',
                        TAG_STYLE[change.tag],
                      )}
                    >
                      {TAG_LABEL[change.tag]}
                    </span>
                    <span>{change.text}</span>
                  </li>
                ))}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}
