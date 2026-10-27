import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Empty state that explains a feature before there is anything to show: what it does and the
 * first step on the left, a preview of the result on the right, three short points underneath.
 * Kept prop-compatible with the shared FeatureIntro (components/app/feature-intro.tsx) so it can
 * be swapped for it.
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
  bullets: [ReactNode, ReactNode, ReactNode];
}) {
  return (
    <section className="overflow-hidden rounded-lg bg-surface hairline shadow-panel">
      <div className="grid gap-6 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center md:p-8">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>
          <div className="mt-2 max-w-md text-sm leading-6 text-fg-2">{description}</div>
          {primaryAction || secondaryAction ? (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {primaryAction}
              {secondaryAction}
            </div>
          ) : null}
        </div>
        {preview ? (
          <div aria-hidden className="min-w-0 rounded-md bg-bg-subtle p-4 hairline">
            {preview}
          </div>
        ) : null}
      </div>
      <ul className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
        {bullets.map((bullet, index) => (
          <li key={index} className="flex gap-2.5 bg-surface px-6 py-4 text-sm text-fg-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
