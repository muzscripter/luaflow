import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand';
import { Card, Header } from '@/components/glossy/glass-card';
import { Glow } from '@/components/glossy/glow';
import { QueryProvider } from '@/components/query-provider';
import { RootDocument, rootMetadata, rootViewport } from '../root-document';

/**
 * One glass card on a quiet blue glow, the same light as the homepage hero. Every auth page
 * (sign up, log in, invites, password reset) sits in the same card so the entrance feels like
 * one door.
 */
export const metadata: Metadata = { ...rootMetadata, robots: { index: false, follow: false } };
export const viewport: Viewport = rootViewport;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument>
      <QueryProvider>
        <div className="relative isolate flex min-h-dvh flex-col overflow-x-hidden bg-bg">
          <Glow placement="top" intensity={0.7} />
          <header className="flex w-full items-center px-4 py-5 sm:px-8">
            <Link href="/" aria-label="shipLua home" className="rounded-sm">
              <Wordmark />
            </Link>
          </header>
          <main
            id="main"
            className="flex flex-1 flex-col items-center justify-start px-4 pt-2 pb-12 sm:pt-8"
          >
            <Card className="max-w-[440px]">
              <Header className="p-6 sm:p-8">{children}</Header>
            </Card>
            <p className="mt-6 max-w-sm text-center text-xs leading-5 text-fg-3">
              Roblox sign-in shares your username and avatar only. shipLua never asks for a Roblox
              password or session cookie.
            </p>
          </main>
        </div>
      </QueryProvider>
    </RootDocument>
  );
}
