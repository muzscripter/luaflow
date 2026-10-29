import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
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

export default function RootLayout({ children }: { children: ReactNode }) {
  // No request data here. Reading headers() would opt every page into dynamic rendering and
  // Cache-Control: no-store, which stops the CDN from caching the marketing site. The dashboard
  // theme script lives in the app layout, where a per-request CSP nonce is available.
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
