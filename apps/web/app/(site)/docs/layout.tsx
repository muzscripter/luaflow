import type { ReactNode } from 'react';
import { DocsNav } from './docs-nav';

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-14 md:py-16">
      <aside className="min-w-0 md:sticky md:top-20 md:self-start">
        <p className="mb-3 hidden px-2.5 text-xs font-semibold text-fg-2 md:block">
          Resource center
        </p>
        <DocsNav />
      </aside>
      <article className="docs-copy min-w-0 max-w-4xl">{children}</article>
    </div>
  );
}
