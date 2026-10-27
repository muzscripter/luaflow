import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthGate } from '@/components/app/auth-gate';
import { Providers } from '@/components/providers';
import { ThemeController } from '@/lib/theme';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <ThemeController />
      <AuthGate>{children}</AuthGate>
    </Providers>
  );
}
