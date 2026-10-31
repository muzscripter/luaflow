'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { OrgProvider } from '@/components/app/org-context';
import { AppShell } from '@/components/app/shell';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useMe, useOrgs } from '@/lib/queries';
import { isTransient } from '@/lib/retry-policy';

export default function OrgLayout({ children }: { children: ReactNode }) {
  const { org: slug } = useParams<{ org: string }>();
  const me = useMe();
  const orgs = useOrgs();
  const membership = orgs.data?.find((item) => item.org.slug === slug);

  useEffect(() => {
    if (membership) {
      try {
        window.localStorage.setItem('lf:last-org', membership.org.slug);
      } catch {
        // non-essential
      }
    }
  }, [membership]);

  const failed = orgs.error ?? me.error;
  if (failed) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState
          title="Your workspaces could not be loaded"
          action={
            <Button
              size="sm"
              onClick={() => {
                void orgs.refetch();
                void me.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          {failed.message}
        </ErrorState>
      </div>
    );
  }
  if (!orgs.data || !me.data) {
    // Retries of a 429/503 keep the query pending; say so rather than spin silently.
    const busy = isTransient(orgs.failureReason) || isTransient(me.failureReason);
    return <FullPageLoading {...(busy ? { label: 'Busy right now, retrying…' } : {})} />;
  }
  if (!membership) {
    // Same answer whether the workspace does not exist or you are not a member.
    return (
      <div className="mx-auto max-w-md p-8 pt-24">
        <EmptyState
          title="Workspace not found"
          action={
            <Button asChild variant="secondary">
              <Link href="/app">Go to your workspaces</Link>
            </Button>
          }
        >
          It may have been renamed, or you may not be a member.
        </EmptyState>
      </div>
    );
  }
  return (
    <OrgProvider org={membership.org} role={membership.role} csrfToken={me.data.csrfToken}>
      <AppShell>{children}</AppShell>
    </OrgProvider>
  );
}
