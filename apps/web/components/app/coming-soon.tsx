import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageBody, PageHeader } from './page-header';

/**
 * Honest placeholder for a section that is not built yet: what it will do, what it depends on
 * and what works today. Never shows sample numbers.
 */
export function ComingSoon({
  title,
  icon: Icon,
  summary,
  points,
  dependsOn,
  today,
}: {
  title: string;
  icon: LucideIcon;
  summary: string;
  points: string[];
  dependsOn?: ReactNode;
  today?: ReactNode;
}) {
  return (
    <>
      <PageHeader
        title={title}
        meta={
          <span className="font-mono tracking-wide text-fg-3 uppercase">Not available yet</span>
        }
      />
      <PageBody>
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <section className="rounded-lg bg-surface p-6 hairline">
            <div className="flex size-10 items-center justify-center rounded-lg bg-surface-2 hairline">
              <Icon className="size-4.5 text-fg-2" aria-hidden />
            </div>
            <p className="mt-5 max-w-xl text-base leading-7 text-fg">{summary}</p>
            <ul className="mt-5 space-y-2.5">
              {points.map((point) => (
                <li key={point} className="flex gap-3 text-sm leading-6 text-fg-2">
                  <span aria-hidden className="mt-2.5 h-px w-3 shrink-0 bg-line-strong" />
                  {point}
                </li>
              ))}
            </ul>
          </section>
          <div className="space-y-4">
            {dependsOn ? (
              <section className="rounded-lg p-5 hairline">
                <h2 className="font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
                  Depends on
                </h2>
                <div className="mt-2 text-sm leading-6 text-fg-2">{dependsOn}</div>
              </section>
            ) : null}
            {today ? (
              <section className="rounded-lg border border-signal/20 bg-signal/[0.03] p-5">
                <h2 className="font-mono text-2xs tracking-[0.12em] text-signal uppercase">
                  Works today
                </h2>
                <div className="mt-2 text-sm leading-6 text-fg-2">{today}</div>
              </section>
            ) : null}
          </div>
        </div>
      </PageBody>
    </>
  );
}
