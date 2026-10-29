'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { useOrgs } from '@/lib/queries';

/**
 * /market (redirected here) opens the Market page of the studio used last, or the first one.
 * Signed-out visitors are sent to sign in by the app layout first.
 */
export default function MarketShortcut() {
  const orgs = useOrgs();
  const router = useRouter();
  useEffect(() => {
    if (!orgs.data) return;
    let last: string | null = null;
    try {
      last = window.localStorage.getItem('lf:last-org');
    } catch {
      // Storage blocked: use the first studio.
    }
    const slug =
      orgs.data.find((item) => item.org.slug === last)?.org.slug ?? orgs.data[0]?.org.slug;
    router.replace(slug ? `/app/${slug}/market` : '/app');
  }, [orgs.data, router]);
  return <FullPageLoading label="Opening Market…" />;
}
