import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand';
import { Providers } from '@/components/providers';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <div className="relative flex min-h-dvh flex-col">
        <div aria-hidden className="bg-grid absolute inset-0 opacity-60" />
        <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
          <Link href="/" aria-label="LuaFlow home" className="rounded-sm">
            <Wordmark />
          </Link>
        </header>
        <main
          id="main"
          className="relative flex flex-1 items-start justify-center px-4 pt-8 pb-16 sm:pt-16"
        >
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
    </Providers>
  );
}
