'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ErrorState } from '@/components/states';
import { useMe, useOrgs } from '@/lib/queries';

const LAST_ORG_KEY = 'lf:last-org';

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
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(LAST_ORG_KEY);
    } catch {
      // storage can be unavailable; fall back to the first workspace
    }
    const target = orgs.data.find((item) => item.org.slug === last) ?? orgs.data[0];
    router.replace(`/app/${target?.org.slug ?? 'new'}`);
  }, [orgs.data, me.data, router]);

  if (orgs.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState title="Your workspaces could not be loaded">{orgs.error.message}</ErrorState>
      </div>
    );
  }
  return <FullPageLoading label="Opening your workspace…" />;
}
