import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand';
import { AppPreview } from './app-preview';

/**
 * The two first-run steps, GameAnalytics style: the form on the left, a still of the app on the
 * right, one quiet card on the dark page.
 */
export function OnboardingFrame({
  step,
  aside,
  children,
}: {
  /** "Step 1 of 2" and the like; left out when someone adds a second studio. */
  step?: string;
  /** Top-right of the page, e.g. Cancel. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-frame">
      <header className="flex items-center justify-between px-4 py-5 sm:px-8">
        <Link href="/" aria-label="shipLua home" className="rounded-sm">
          <Wordmark />
        </Link>
        {aside}
      </header>
      <main
        id="main"
        className="flex flex-1 items-start justify-center px-4 py-6 lg:items-center lg:py-10"
      >
        <div className="grid w-full max-w-6xl items-stretch overflow-hidden rounded-xl bg-bg hairline lg:grid-cols-2">
          <div className="flex justify-center px-5 py-8 sm:px-10 sm:py-12">
            <div className="w-full max-w-sm animate-fade-up">
              {step ? <p className="mb-3 text-xs font-medium text-fg-2">{step}</p> : null}
              {children}
            </div>
          </div>
          <div className="relative hidden min-h-[28rem] items-center border-l border-line bg-[linear-gradient(160deg,var(--color-bg)_30%,rgb(47_91_255/0.18))] p-6 lg:flex xl:p-10">
            <div className="w-full min-w-0">
              <AppPreview />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
