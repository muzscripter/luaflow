'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useMe } from '@/lib/queries';
import { isTransient } from '@/lib/retry-policy';

/** Renders children only for a signed-in user; otherwise sends them to log in. */
export function AuthGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (me.data === null) {
      // Keep the query too, so links such as /app/studio?code=… survive signing in.
      router.replace(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
      return;
    }
    if (me.data?.needsPolicyAcceptance) {
      // Come back here afterwards (for example /app/cli?code=… while approving a CLI sign-in).
      router.replace(
        `/accept-policies?next=${encodeURIComponent(pathname + window.location.search)}`,
      );
    }
  }, [me.data, pathname, router]);

  if (me.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState
          title="shipLua could not be reached"
          action={
            <Button size="sm" onClick={() => void me.refetch()}>
              Try again
            </Button>
          }
        >
          {me.error.message}
        </ErrorState>
      </div>
    );
  }
  if (!me.data || me.data.needsPolicyAcceptance) {
    return isTransient(me.failureReason) ? (
      <FullPageLoading label="Busy right now, retrying…" />
    ) : (
      <FullPageLoading />
    );
  }
  return children;
}

export function FullPageLoading({ label }: { label?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <LoadingState {...(label ? { label } : {})} />
    </div>
  );
}
