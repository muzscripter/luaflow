import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { ScrollReset } from '@/components/scroll-reset';
import { siteUrl } from '@/lib/site-url';

const description =
  'Plan updates, coordinate your team, watch how your Roblox games perform and let AI handle the operational work, with every change waiting for your approval.';

export const metadata: Metadata = {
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

export const viewport: Viewport = {
  themeColor: '#09090b',
  colorScheme: 'dark',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the per-request nonce opts every page into dynamic rendering so Next can stamp the
  // same nonce on its script tags. That lets CSP drop script 'unsafe-inline' site-wide.
  // Static assets under /_next/static remain cached; HTML is not.
  await headers();
  return (
    // The dashboard sets data-theme on <html> before hydration, from the saved choice.
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ScrollReset />
        {children}
      </body>
    </html>
  );
}
