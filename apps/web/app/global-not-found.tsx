import type { Metadata } from 'next';
import { RootDocument, rootMetadata } from './root-document';
import Link from 'next/link';
import { Wordmark } from '@/components/brand';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  ...rootMetadata,
  title: 'Page not found',
  robots: { index: false },
};

/**
 * Any unknown address: the site's own frame and dark grey, with a way back. A global not-found
 * page, because the site has one root layout per section (see root-document.tsx).
 */
export default function GlobalNotFound() {
  return (
    <RootDocument>
      <div className="relative isolate flex min-h-dvh flex-col bg-bg text-fg">
        {/* A static header: the interactive site header would ship its script with every page. */}
        <header className="mx-auto flex w-full max-w-[1200px] items-center gap-6 px-4 pt-4 sm:px-6">
          <Link href="/" aria-label="shipLua home" className="rounded-sm">
            <Wordmark />
          </Link>
          <nav aria-label="Site" className="ml-auto flex gap-3 text-[13px] text-fg-2 sm:gap-5">
            <Link href="/features" className="inline-flex min-h-11 items-center hover:text-fg">
              Features
            </Link>
            <Link href="/pricing" className="inline-flex min-h-11 items-center hover:text-fg">
              Pricing
            </Link>
            <Link href="/docs" className="inline-flex min-h-11 items-center hover:text-fg">
              Docs
            </Link>
            <Link href="/login" className="inline-flex min-h-11 items-center hover:text-fg">
              Log in
            </Link>
          </nav>
        </header>
        <main id="main" className="flex flex-1 flex-col items-center justify-center px-4 py-24">
          <p className="text-sm font-medium text-accent">404</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Page not found</h1>
          <p className="mt-3 max-w-sm text-center text-fg-2">
            That address doesn’t lead anywhere. It may have moved, or the link has a typo.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild variant="primary">
              <Link href="/">Go home</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/app">Open the dashboard</Link>
            </Button>
          </div>
        </main>
        <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-x-6 px-4 pb-4 text-xs text-fg-2 sm:px-6">
          <span>© {new Date().getFullYear()} shipLua</span>
          <nav aria-label="Legal" className="flex gap-4">
            <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-fg">
              Privacy
            </Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-fg">
              Terms
            </Link>
            <Link href="/contact" className="inline-flex min-h-11 items-center hover:text-fg">
              Contact
            </Link>
          </nav>
        </footer>
      </div>
    </RootDocument>
  );
}
