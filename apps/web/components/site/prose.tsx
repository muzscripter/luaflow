import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/cn';

/** Long-form text styling for docs and policy pages. */
export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'max-w-3xl text-[15px] leading-7 text-fg-2',
        '[&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:scroll-mt-20 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_h2]:text-fg',
        '[&_h3]:mt-8 [&_h3]:mb-2 [&_h3]:text-sm [&_h3]:font-medium [&_h3]:text-fg',
        '[&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5',
        '[&_li]:marker:text-fg-3 [&_strong]:font-medium [&_strong]:text-fg',
        '[&_a]:text-fg [&_a]:underline [&_a]:decoration-line-strong [&_a]:underline-offset-4 hover:[&_a]:decoration-fg-3',
        '[&_:not(pre)>code]:rounded-sm [&_:not(pre)>code]:bg-surface-2 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.85em] [&_:not(pre)>code]:text-fg',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  lead,
  wide = false,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  /** Title on the left and the lead on the right, so a hero doesn't leave a blank column. */
  wide?: boolean;
}) {
  return (
    <header
      className={cn(
        wide
          ? 'lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end lg:gap-12'
          : 'max-w-3xl',
      )}
    >
      <div>
        <p className="t-eyebrow text-fg-2">{eyebrow}</p>
        <h1 className="t-hero mt-3 motion-safe:animate-fade-up">{title}</h1>
      </div>
      {lead ? (
        <p
          className={cn('t-lead mt-5 max-w-xl text-fg-2', wide && 'lg:mt-0 lg:max-w-none lg:pb-1')}
        >
          {lead}
        </p>
      ) : null}
    </header>
  );
}

export function Callout({
  title,
  children,
  tone = 'neutral',
}: {
  title: string;
  children: ReactNode;
  tone?: 'neutral' | 'warn';
}) {
  // Warn uses the shared Alert (warning) so docs match the theme — not a brown/gold box.
  if (tone === 'warn') {
    return (
      <Alert variant="warning" title={title} className="my-6">
        {children}
      </Alert>
    );
  }
  return (
    <aside className="my-6 rounded-lg bg-surface p-4 text-sm leading-6 hairline [&_p]:my-0">
      <p className="font-medium text-fg">{title}</p>
      <div className="mt-1 text-fg-2">{children}</div>
    </aside>
  );
}
