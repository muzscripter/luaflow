'use client';

import { ArrowRight, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard } from '@/components/dash';
import { cn } from '@/lib/cn';
import { useFolded } from '@/lib/use-folded';

/**
 * A titled panel on Home. The title folds it away, remembered on this browser, so each
 * person keeps only the sections they read. `flush` lets a table or list run edge to edge.
 */
export function Section({
  title,
  action,
  flush,
  children,
}: {
  title: string;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  const { org } = useOrg();
  const [folded, toggle] = useFolded(`lf:home-folded:${org.id}:${title}`);
  const heading = (
    <button
      type="button"
      aria-expanded={!folded}
      onClick={toggle}
      className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 text-[13px] font-medium text-fg hover:text-fg-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <ChevronDown
        aria-hidden
        className={cn(
          'size-3.5 text-fg-3 transition-transform duration-200',
          folded && '-rotate-90',
        )}
      />
      {title}
    </button>
  );
  const body = folded ? null : children;
  if (flush) {
    return (
      <section className="space-y-2">
        <header className="flex items-baseline justify-between gap-4 px-0.5">
          <h2>{heading}</h2>
          {folded ? null : action}
        </header>
        {body}
      </section>
    );
  }
  return (
    <DashCard title={heading} actions={folded ? null : action} padding="none" collapsed={folded}>
      {body}
    </DashCard>
  );
}

export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg focus-visible:text-fg"
    >
      {children}
      <ArrowRight className="size-3" aria-hidden />
    </Link>
  );
}

/** One quiet line inside a card when it has nothing to list. */
export function CardNote({ children }: { children: ReactNode }) {
  return <p className="px-3 py-3 text-[13px] text-fg-3">{children}</p>;
}
