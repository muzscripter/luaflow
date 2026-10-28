import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AuthGate } from '@/components/app/auth-gate';
import { Providers } from '@/components/providers';
import { ThemeController } from '@/lib/theme';
import { THEME_SCRIPT } from '@/lib/theme-script';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false, follow: false } };

/** Session pages are rendered per request and must not be stored by a CDN. */
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <Providers>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <ThemeController />
      <AuthGate>{children}</AuthGate>
    </Providers>
  );
}
