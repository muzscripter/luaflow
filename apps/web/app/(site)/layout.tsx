import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { RootDocument, rootMetadata, rootViewport } from '../root-document';
import { SiteFooter } from '@/components/site/site-footer';
import { OffscreenPause } from '@/components/site/fx/offscreen-pause';
import { PointerTracker } from '@/components/site/fx/pointer-tracker';
import { RevealObserver } from '@/components/site/fx/reveal-observer';
import { SmoothScroll } from '@/components/site/fx/smooth-scroll';
import { SiteHeader } from '@/components/site/site-header';

/** Marketing pages are regenerated at most hourly so a CDN can serve them. */
export const revalidate = 3600;

export const metadata: Metadata = rootMetadata;
export const viewport: Viewport = rootViewport;

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument>
      <div className="site-root relative isolate flex min-h-dvh flex-col">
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
        <RevealObserver />
        <OffscreenPause />
        <SmoothScroll />
        <SiteHeader />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
    </RootDocument>
  );
}
