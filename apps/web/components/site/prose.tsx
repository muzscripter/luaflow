import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Long-form text styling for docs and policy pages. */
export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'max-w-2xl text-[15px] leading-7 text-fg-2',
        '[&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:scroll-mt-20 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-fg',
        '[&_h3]:mt-8 [&_h3]:mb-2 [&_h3]:text-sm [&_h3]:font-medium [&_h3]:text-fg',
        '[&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5',
        '[&_li]:marker:text-fg-3 [&_strong]:font-medium [&_strong]:text-fg',
        '[&_a]:text-fg [&_a]:underline [&_a]:decoration-line-strong [&_a]:underline-offset-4 hover:[&_a]:decoration-signal',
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
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
}) {
  return (
    <header className="max-w-2xl">
      <p className="font-mono text-2xs tracking-[0.14em] text-signal uppercase">{eyebrow}</p>
      <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.035em] md:text-5xl">
        {title}
      </h1>
      {lead ? (
        <p className="mt-5 text-base leading-7 text-fg-2 md:text-lg md:leading-8">{lead}</p>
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
  return (
    <aside
      className={cn(
        'my-6 rounded-lg p-4 text-sm leading-6',
        tone === 'warn' ? 'border border-warn/30 bg-warn/[0.06]' : 'bg-surface hairline',
      )}
    >
      <p className={cn('font-medium', tone === 'warn' ? 'text-warn' : 'text-fg')}>{title}</p>
      <div className="mt-1 text-fg-2">{children}</div>
    </aside>
  );
}
