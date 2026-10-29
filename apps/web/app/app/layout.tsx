import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AuthGate } from '@/components/app/auth-gate';
import { Providers } from '@/components/providers';
import { ThemeController } from '@/lib/theme';
import { THEME_SCRIPT, serverPalette, serverTheme } from '@/lib/theme-script';
import { RootDocument, rootMetadata, rootViewport } from '../root-document';

export const metadata: Metadata = {
  ...rootMetadata,
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

/** Session pages are rendered per request and must not be stored by a CDN. */
export const dynamic = 'force-dynamic';

async function themeFromRequest() {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  const cookie = jar.get('lf-theme')?.value;
  return {
    theme: serverTheme(cookie, head.get('sec-ch-prefers-color-scheme')),
    palette: serverPalette(cookie),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { theme } = await themeFromRequest();
  return theme === 'light' ? { themeColor: '#ffffff', colorScheme: 'light' } : rootViewport;
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  // Set on the server from the theme cookie, so the first paint is already the right theme.
  const { theme, palette } = await themeFromRequest();
  return (
    <RootDocument theme={theme} palette={palette}>
      <Providers>
        {/* Still runs for "system" without a client hint, and saves older choices as a cookie. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <ThemeController />
        <AuthGate>{children}</AuthGate>
      </Providers>
    </RootDocument>
  );
}
