'use client';

import { BookOpen, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { HelpActions, HelpPanel } from '@/components/trust/help-panel';
import { Input } from '@/components/ui/field';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { learnChapters, searchLessons, type LearnLessonMeta } from '@/lib/learn/catalog';

export function LearnIndex() {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchLessons(query), [query]);
  const chapters = useMemo(() => learnChapters(), []);
  const { href } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get('tab') === 'help' ? 'help' : 'lessons';
  const setTab = (value: 'lessons' | 'help') => {
    router.replace(value === 'help' ? `${pathname}?tab=help` : pathname, { scroll: false });
  };

  return (
    <>
      <PageHeader
        title="Learn"
        description={
          tab === 'help'
            ? 'Known problems and what we are doing about them, the reports you sent, and a direct line to the shipLua team.'
            : 'A short course on analytics, retention, funnels, tests and live ops — built on the help docs.'
        }
        help={{
          title: 'Learn',
          body: 'Lessons explain the numbers you see in shipLua. Help lists known problems, your reports, and the docs for each feature.',
          href: '/docs',
        }}
        actions={tab === 'help' ? <HelpActions /> : undefined}
        tabs={
          <SegmentedTabs
            label="Learn"
            tabs={[
              { value: 'lessons', label: 'Lessons' },
              { value: 'help', label: 'Help and feedback' },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />
      <PageBody className="space-y-8">
        {tab === 'help' ? <HelpPanel /> : null}
        {tab === 'help' ? null : (
          <>
            <label className="relative block max-w-md">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search lessons"
                className="pl-8"
                aria-label="Search lessons"
              />
            </label>

            {query.trim() ? (
              <section aria-label="Search results" className="space-y-2">
                <p className="text-xs text-fg-3">
                  {results.length === 0 ? 'No lessons match.' : `${results.length} lessons`}
                </p>
                <LessonList lessons={results} base={href('/learn')} />
              </section>
            ) : (
              <div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
                <nav aria-label="Chapters" className="space-y-4 text-sm">
                  {chapters.map(({ chapter, lessons }) => (
                    <div key={chapter}>
                      <p className="mb-1.5 text-2xs font-medium tracking-wide text-fg-3 uppercase">
                        {chapter}
                      </p>
                      <ul className="space-y-0.5">
                        {lessons.map((lesson) => (
                          <li key={lesson.slug}>
                            <Link
                              href={href(`/learn/${lesson.slug}`)}
                              className="block rounded-md px-2 py-1 text-fg-2 hover:bg-surface-2 hover:text-fg"
                            >
                              {lesson.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </nav>
                <div className="space-y-6">
                  {chapters.map(({ chapter, lessons }) => (
                    <section key={chapter} aria-labelledby={`ch-${chapter}`}>
                      <h2
                        id={`ch-${chapter}`}
                        className="mb-3 flex items-center gap-2 text-sm font-medium text-fg"
                      >
                        <BookOpen className="size-3.5 text-fg-3" aria-hidden />
                        {chapter}
                      </h2>
                      <LessonList lessons={lessons} base={href('/learn')} />
                    </section>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

function LessonList({ lessons, base }: { lessons: LearnLessonMeta[]; base: string }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline">
      {lessons.map((lesson) => (
        <li key={lesson.slug}>
          <Link
            href={`${base}/${lesson.slug}`}
            className="block px-4 py-3 transition-colors hover:bg-surface-2"
          >
            <span className="block text-sm font-medium text-fg">{lesson.title}</span>
            <span className="mt-0.5 block text-xs text-fg-3">{lesson.summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function LearnToc({ active }: { active?: string }) {
  const { href } = useOrg();
  const chapters = learnChapters();
  return (
    <nav aria-label="Course" className="space-y-4 text-sm">
      <Link
        href={href('/learn')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-3 hover:text-fg"
      >
        <BookOpen className="size-3.5" aria-hidden />
        All lessons
      </Link>
      {chapters.map(({ chapter, lessons }) => (
        <div key={chapter}>
          <p className="mb-1.5 text-2xs font-medium tracking-wide text-fg-3 uppercase">{chapter}</p>
          <ul className="space-y-0.5">
            {lessons.map((lesson) => (
              <li key={lesson.slug}>
                <Link
                  href={href(`/learn/${lesson.slug}`)}
                  className={cn(
                    'block rounded-md px-2 py-1 hover:bg-surface-2 hover:text-fg',
                    active === lesson.slug ? 'bg-surface-2 font-medium text-fg' : 'text-fg-2',
                  )}
                >
                  {lesson.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
