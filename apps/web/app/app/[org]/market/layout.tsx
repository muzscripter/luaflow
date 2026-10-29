import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('marketplace');

export default function MarketLayout({ children }: { children: ReactNode }) {
  return children;
}
