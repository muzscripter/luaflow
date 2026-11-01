'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ErrorState } from '@/components/states';
import { LAST_PLACE_KEY, resolveAppLanding } from '@/lib/app-landing';
import { isApiError, useMe, useOrgs } from '@/lib/queries';

/**
 * Post-login gate. One studio opens that studio's Home (Command Center). Several studios
 * open the picker. Prior redesigns of `/app/[org]` looked unchanged because this always
 * sent everyone to `/app/studios` first.
 */
export default function AppIndex() {
  const me = useMe();
  const orgs = useOrgs();
  const router = useRouter();

  useEffect(() => {
    if (!orgs.data || !me.data) {
      return;
    }
    const first = orgs.data[0]?.org;
    let lastPlace: string | null = null;
    try {
      lastPlace = window.localStorage.getItem(LAST_PLACE_KEY);
    } catch {
      // Private window or blocked storage: open the usual landing.
    }
    router.replace(
      resolveAppLanding({
        orgCount: orgs.data.length,
        ...(first ? { singleSlug: first.slug } : {}),
        onboarded: me.data.user.onboarded,
        lastPlace,
        slugs: orgs.data.map((item) => item.org.slug),
      }),
    );
  }, [orgs.data, me.data, router]);

  if (orgs.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState
          title="Your workspaces could not be loaded"
          requestId={isApiError(orgs.error) ? orgs.error.body.requestId : undefined}
          onRetry={() => void orgs.refetch()}
        >
          {orgs.error.message}
        </ErrorState>
      </div>
    );
  }
  return <FullPageLoading label="Opening your workspace…" />;
}
