import type { ReactNode } from 'react';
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
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
        {eyebrow || title || lead ? (
          <div className="mb-10 max-w-2xl md:mb-12">
            {eyebrow ? <p className="t-eyebrow">{eyebrow}</p> : null}
            {title ? <h2 className="t-h2 mt-2">{title}</h2> : null}
            {lead ? <p className="t-lead mt-4 max-w-xl">{lead}</p> : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
