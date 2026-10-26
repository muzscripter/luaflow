import type { ReactNode } from 'react';
import { DocsNav } from './docs-nav';

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[200px_1fr] md:gap-12 md:py-16">
      <aside className="md:sticky md:top-20 md:self-start">
        <p className="mb-3 hidden px-2.5 font-mono text-2xs tracking-[0.14em] text-fg-3 uppercase md:block">
          Docs
        </p>
        <DocsNav />
      </aside>
      <article className="min-w-0">{children}</article>
    </div>
  );
}
