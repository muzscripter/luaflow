import { CHANGELOG } from '@luaflow/contracts';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

/** One light row: the three newest changelog entries, each linking to its changelog note. */
export function RecentAdditions() {
  const entries = CHANGELOG.slice(0, 3);
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="recent-title" className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="recent-title" className="text-sm font-medium text-fg">
          Recently added
        </h2>
        <Link
          href="/changelog"
          className="inline-flex items-center gap-1 text-sm text-accent hover:text-fg"
        >
          Changelog <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              href={`/changelog#${entry.id}`}
              className="block h-full rounded-lg bg-surface p-4 hairline hover:bg-surface-2"
            >
              <time dateTime={entry.date} className="text-xs text-fg-3">
                {day.format(new Date(`${entry.date}T00:00:00Z`))}
              </time>
              <span className="mt-1 block text-sm font-medium text-fg">{entry.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
