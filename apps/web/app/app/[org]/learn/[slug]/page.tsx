import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LearnToc } from '@/components/learn/learn-shell';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { Prose } from '@/components/site/prose';
import { LEARN_LESSONS } from '@/lib/learn/catalog';
import { loadLesson } from '@/lib/learn/load-lesson';
import { renderLearnMdx } from '@/lib/learn/mdx';

export function generateStaticParams() {
  return LEARN_LESSONS.map((lesson) => ({ slug: lesson.slug }));
}

export default async function LearnLessonPage({
  params,
}: {
  params: Promise<{ org: string; slug: string }>;
}) {
  const { org, slug } = await params;
  const lesson = loadLesson(slug);
  if (!lesson) notFound();

  const index = LEARN_LESSONS.findIndex((entry) => entry.slug === slug);
  const prev = index > 0 ? LEARN_LESSONS[index - 1] : undefined;
  const next =
    index >= 0 && index < LEARN_LESSONS.length - 1 ? LEARN_LESSONS[index + 1] : undefined;
  const base = `/app/${org}/learn`;

  return (
    <>
      <PageHeader
        title={lesson.meta.title}
        description={lesson.meta.summary}
        help={{
          title: lesson.meta.title,
          body: 'Part of the Learn course. Related setup steps live in the help docs linked below.',
          href: lesson.meta.docs[0] ?? '/docs',
        }}
      />
      <PageBody>
        <div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
            <LearnToc active={slug} />
          </aside>
          <article className="min-w-0">
            <p className="t-eyebrow text-fg-3">{lesson.meta.chapter}</p>
            <Prose className="mt-4">{renderLearnMdx(lesson.body)}</Prose>
            {lesson.meta.docs.length > 0 ? (
              <div className="mt-10 border-t border-line pt-6">
                <p className="text-xs font-medium text-fg-3">Related docs</p>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {lesson.meta.docs.map((doc) => (
                    <li key={doc}>
                      <Link
                        href={doc}
                        className="text-fg underline decoration-line-strong underline-offset-4"
                      >
                        {doc.replace(/^\/docs\/?/, '') || 'Getting started'}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <nav
              aria-label="Lesson sequence"
              className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-sm"
            >
              {prev ? (
                <Link href={`${base}/${prev.slug}`} className="text-fg-2 hover:text-fg">
                  ← {prev.title}
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link href={`${base}/${next.slug}`} className="text-fg-2 hover:text-fg">
                  {next.title} →
                </Link>
              ) : (
                <Link href={base} className="text-fg-2 hover:text-fg">
                  Back to Learn
                </Link>
              )}
            </nav>
          </article>
        </div>
      </PageBody>
    </>
  );
}
