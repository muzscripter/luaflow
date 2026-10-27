'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ErrorState } from '@/components/states';
import { useMe, useOrgs } from '@/lib/queries';

export default function AppIndex() {
  const me = useMe();
  const orgs = useOrgs();
  const router = useRouter();

  useEffect(() => {
    if (!orgs.data || !me.data) {
      return;
    }
    if (orgs.data.length === 0) {
      router.replace(me.data.user.onboarded ? '/app/new' : '/app/welcome');
      return;
    }
    // Signing in lands on the studio list, so you pick where to go rather than being dropped
    // into the last studio you had open.
    router.replace('/app/studios');
  }, [orgs.data, me.data, router]);

  if (orgs.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState title="Your workspaces could not be loaded">{orgs.error.message}</ErrorState>
      </div>
    );
  }
  return <FullPageLoading label="Opening your studios…" />;
}
