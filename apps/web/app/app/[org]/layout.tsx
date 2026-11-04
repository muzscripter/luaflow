'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ModuleGate } from '@/components/app/module-gate';
import { OrgProvider } from '@/components/app/org-context';
import { AppShell } from '@/components/app/shell';
import { DensityEffect } from '@/components/app/density-effect';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GatedQueryClient } from '@/lib/gated-query-client';
import { LAST_PLACE_KEY } from '@/lib/app-landing';
import { useMe, useOrgs } from '@/lib/queries';
import { isTransient } from '@/lib/retry-policy';
import { setupGateFor } from '@/lib/setup-gate';

export default function OrgLayout({ children }: { children: ReactNode }) {
  const { org: slug } = useParams<{ org: string }>();
  const me = useMe();
  const orgs = useOrgs();
  const membership = orgs.data?.find((item) => item.org.slug === slug);
  const queryClient = useQueryClient();
  const pathname = usePathname();
  // Set during render so the shell's and page's first queries already see it.
  const gated = queryClient instanceof GatedQueryClient ? queryClient : null;
  const pausedOrg =
    me.data && membership
      ? setupGateFor(me.data, membership.role).blocked
        ? membership.org.id
        : null
      : undefined;
  if (gated && pausedOrg !== undefined) gated.setPausedOrg(pausedOrg);
  // Re-applied after mount (React may run effect cleanups in development) and released when you
  // leave the studio, so pages outside it (such as the CLI sign-in) still load and show the gate.
  useEffect(() => {
    if (gated && pausedOrg !== undefined) gated.setPausedOrg(pausedOrg);
  }, [gated, pausedOrg]);
  useEffect(() => () => gated?.setPausedOrg(null), [gated]);

  useEffect(() => {
    if (membership) {
      try {
        window.localStorage.setItem('lf:last-org', membership.org.slug);
      } catch {
        // non-essential
      }
    }
  }, [membership]);

  // Remember the page (game and tab included) so reopening the app lands back here.
  // Tabs and filters live in the query string, so the page is saved again when it is hidden.
  useEffect(() => {
    if (!membership) return;
    const save = () => {
      try {
        window.localStorage.setItem(
          LAST_PLACE_KEY,
          window.location.pathname + window.location.search,
        );
      } catch {
        // non-essential
      }
    };
    save();
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [membership, pathname]);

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
      <DensityEffect />
      <AppShell>
        <ModuleGate>{children}</ModuleGate>
      </AppShell>
    </OrgProvider>
  );
}
