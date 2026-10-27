import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { CardSpotlight } from '@/components/ui/card-spotlight';
import { cn } from '@/lib/cn';

export interface FeatureNote {
  title: string;
  body: ReactNode;
}

/**
 * The calm first view of a section that has nothing to show yet, GameAnalytics style: what it
 * answers in two sentences, one action, a small picture of the result, and three short notes.
 * Pictures are drawn shapes marked "Example"; they never carry numbers that look real.
 */
export function FeatureIntro({
  title,
  description,
  actions,
  preview,
  notes,
  notice,
  className,
}: {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  preview?: ReactNode;
  notes?: FeatureNote[];
  /** One line above the panel saying what is missing, when something is. */
  notice?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-4', className)}>
      {notice ? (
        <p className="rounded-md border border-brand/25 bg-brand/[0.07] px-4 py-2.5 text-sm text-fg-2">
          {notice}
        </p>
      ) : null}
      <CardSpotlight
        radius={420}
        className="overflow-hidden rounded-xl border-0 p-0 shadow-panel"
        role="region"
        aria-label={title}
      >
        <div className="relative z-20 grid gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-center">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-[-0.01em] text-fg">{title}</h2>
            <div className="mt-3 max-w-xl space-y-3 text-sm leading-6 text-fg-2">{description}</div>
            {actions ? (
              <div className="mt-6 flex flex-wrap items-center gap-2">{actions}</div>
            ) : null}
          </div>
          {preview ? (
            <figure
              aria-label="Example of what this section shows"
              className="relative overflow-hidden rounded-lg bg-bg-subtle p-4 hairline"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_100%_0%,rgb(47_91_255/0.14),transparent_60%)]"
              />
              <figcaption className="relative mb-3 flex items-center justify-between text-2xs text-fg-3">
                <span>Example</span>
              </figcaption>
              <div className="relative">{preview}</div>
            </figure>
          ) : null}
        </div>
        {notes?.length ? (
          <ul className="relative z-20 grid gap-5 border-t border-line px-6 py-5 sm:px-8 md:grid-cols-3">
            {notes.map((note) => (
              <li key={note.title} className="flex gap-3">
                <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg">{note.title}</p>
                  <p className="mt-1 text-sm leading-6 text-fg-3">{note.body}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardSpotlight>
    </div>
  );
}
