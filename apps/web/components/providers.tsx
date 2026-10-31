'use client';

import type { ReactNode } from 'react';
import { QueryProvider } from './query-provider';
import { ConfirmProvider } from '@/components/ui/confirm-dialog';
import { Toaster } from '@/components/ui/toaster';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <Toaster>
        <ConfirmProvider>{children}</ConfirmProvider>
      </Toaster>
    </QueryProvider>
  );
}
