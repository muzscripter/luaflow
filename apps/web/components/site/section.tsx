import type { ReactNode } from 'react';
import { SectionLabel } from '@/components/ui/misc';
import { cn } from '@/lib/cn';

export function Section({
  id,
  eyebrow,
  title,
  lead,
  children,
  className,
}: {
  id?: string;
  eyebrow?: string;
  title?: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  /** Applies to the full-width band (borders, backgrounds). */
  className?: string;
}) {
  return (
    <section id={id} className={cn('scroll-mt-14', className)}>
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
        {eyebrow || title || lead ? (
          <div className="mb-10 max-w-2xl md:mb-14">
            {eyebrow ? <SectionLabel className="text-signal">{eyebrow}</SectionLabel> : null}
            {title ? (
              <h2 className="mt-3 font-display text-3xl leading-[1.1] font-semibold tracking-[-0.03em] md:text-[2.5rem]">
                {title}
              </h2>
            ) : null}
            {lead ? <p className="mt-4 text-[15px] leading-7 text-fg-2">{lead}</p> : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
