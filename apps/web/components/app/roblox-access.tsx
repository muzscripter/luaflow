'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** The one in-app pointer to the sign-in versus game-access explanation. */
export function RobloxAccessLink({
  className,
  children = 'Sign-in and game access are different',
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link href="/docs/connect-roblox" className={cn('underline underline-offset-4', className)}>
      {children}
    </Link>
  );
}

/**
 * The short form of that explanation, shown once on Integrations. Home and Settings link here
 * or to the docs page instead of repeating it.
 */
export function RobloxAccessNote() {
  return (
    <section id="roblox-access" className="rounded-lg bg-surface px-4 py-3 hairline">
      <h2 className="text-sm font-medium text-fg">Sign-in and game access are different</h2>
      <p className="mt-1 text-sm text-fg-2">
        Signing in with Roblox proves who you are. Connecting Roblox to this studio lets ShipLua
        read your games’ analytics. ShipLua never asks for your Roblox password or cookie.{' '}
        <RobloxAccessLink>Read how connecting works</RobloxAccessLink>.
      </p>
    </section>
  );
}
