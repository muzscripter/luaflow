import type { ReactNode } from 'react';

/**
 * Empty state that explains a feature before there is anything to list: what it answers, a small
 * preview of what it will look like, and three points. Same props as the shared FeatureIntro
 * planned at components/app/feature-intro.tsx, so this one can be swapped for it.
 */
export function FeatureIntro({
  title,
  description,
  primaryAction,
  secondaryAction,
  preview,
  bullets,
}: {
  title: string;
  description: ReactNode;
  primaryAction?: ReactNode;
  secondaryAction?: ReactNode;
  preview?: ReactNode;
  bullets: readonly [string, string, string];
}) {
  return (
    <section
      aria-label={title}
      className="grid gap-8 overflow-hidden rounded-lg bg-surface p-6 hairline shadow-panel sm:p-8 lg:grid-cols-[1.1fr_1fr] lg:items-center"
    >
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-fg">{title}</h2>
        <div className="mt-2 max-w-lg text-sm leading-6 text-fg-2">{description}</div>
        <ul className="mt-5 space-y-2.5">
          {bullets.map((point) => (
            <li key={point} className="flex gap-3 text-sm leading-6 text-fg-2">
              <span aria-hidden className="mt-2.5 h-px w-3 shrink-0 bg-line-strong" />
              {point}
            </li>
          ))}
        </ul>
        {primaryAction || secondaryAction ? (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {primaryAction}
            {secondaryAction}
          </div>
        ) : null}
      </div>
      {preview ? (
        <div aria-hidden className="pointer-events-none min-w-0 select-none">
          {preview}
        </div>
      ) : null}
    </section>
  );
}
