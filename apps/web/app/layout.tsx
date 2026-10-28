import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { THEME_SCRIPT } from '@/lib/theme-script';

export const metadata: Metadata = {
  title: { default: 'shipLua · Analytics and live ops for Roblox games', template: '%s · shipLua' },
  description:
    'Powerful for studios, easy for everyone who ships. Analytics, Market discovery, live ops and AI agents for Roblox — with every change waiting for your approval.',
  // Favicon is public/icon.svg (moon + star). apple-icon.png is also discovered from app/.
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#09090b',
  colorScheme: 'dark',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the request makes every page dynamic, which the per-request CSP nonce requires.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    // The dashboard sets data-theme on <html> before hydration, from the saved choice.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
