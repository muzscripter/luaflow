'use client';

import { MutationCache, QueryCache, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { GatedQueryClient } from '@/lib/gated-query-client';
import { refreshModulesOnDisabled } from '@/lib/module-disabled';
import { retryDelay, shouldRetry } from '@/lib/retry-policy';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const created: GatedQueryClient = new GatedQueryClient({
      // A turned-off module answers `module_disabled`: reload the module list so its page closes.
      queryCache: new QueryCache({ onError: (error) => refreshModulesOnDisabled(created, error) }),
      mutationCache: new MutationCache({
        onError: (error) => refreshModulesOnDisabled(created, error),
      }),
      defaultOptions: {
        queries: {
          staleTime: 15_000,
          refetchOnWindowFocus: false,
          // Client errors (403, 404, 422) will not change on retry; 429/503 back off and retry.
          retry: shouldRetry,
          retryDelay,
        },
      },
    });
    return created;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
