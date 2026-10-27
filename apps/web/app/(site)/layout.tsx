import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site/site-footer';
import { PointerTracker } from '@/components/site/fx/pointer-tracker';
import { SiteHeader } from '@/components/site/site-header';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div data-site className="relative isolate flex min-h-dvh flex-col">
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[900px] overflow-hidden">
        <div className="site-aurora" />
        <div className="site-grain" />
        <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-b from-transparent to-bg" />
      </div>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface-3 focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <PointerTracker />
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
