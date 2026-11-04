'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { GatedQueryClient } from '@/lib/gated-query-client';
import { retryDelay, shouldRetry } from '@/lib/retry-policy';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new GatedQueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            // Client errors (403, 404, 422) will not change on retry; 429/503 back off and retry.
            retry: shouldRetry,
            retryDelay,
          },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
