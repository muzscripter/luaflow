import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { ScrollReset } from '@/components/scroll-reset';
import { siteUrl } from '@/lib/site-url';

/*
 * The site has three root layouts, each rendering this document: marketing ((site)), sign-in
 * ((auth)) and the dashboard (app/), which also sets <html data-theme> on the server from the
 * saved theme, so it never paints the wrong theme. Every page is rendered per request for the CSP
 * nonce. Moving between sections is a full page load, which they already were in practice.
 */

const description =
  'Plan updates, coordinate your team, watch how your Roblox games perform and let AI handle the operational work, with every change waiting for your approval.';

export const rootMetadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'shipLua · Analytics and live ops for Roblox games', template: '%s · shipLua' },
  description,
  alternates: { canonical: './' },
  openGraph: {
    type: 'website',
    siteName: 'shipLua',
    description,
  },
  twitter: {
    card: 'summary_large_image',
    description,
  },
  // Favicon is public/icon.svg (moon + star). apple-icon.png is also discovered from app/.
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const rootViewport: Viewport = {
  themeColor: '#09090b',
  colorScheme: 'dark',
};

export async function RootDocument({
  children,
  theme,
  palette,
}: {
  children: ReactNode;
  /** The dashboard's theme, known on the server; marketing pages have none and stay dark. */
  theme?: 'light' | 'dark' | undefined;
  /** "classic" for the Classic blue light theme. */
  palette?: 'classic' | undefined;
}) {
  // Reading the per-request nonce opts every page into dynamic rendering so Next can stamp the
  // same nonce on its script tags. That lets CSP drop script 'unsafe-inline' site-wide.
  // Static assets under /_next/static remain cached; HTML is not.
  await headers();
  return (
    // The dashboard's pre-paint script may still adjust data-theme (the "system" choice).
    <html lang="en" data-theme={theme} data-palette={palette} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ScrollReset />
        {children}
      </body>
    </html>
  );
}
