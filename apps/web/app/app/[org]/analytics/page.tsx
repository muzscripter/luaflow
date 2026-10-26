'use client';

import { BarChart3 } from 'lucide-react';
import Link from 'next/link';
import { ComingSoon } from '@/components/app/coming-soon';
import { useOrg } from '@/components/app/org-context';

export default function AnalyticsPage() {
  const { href } = useOrg();
  return (
    <ComingSoon
      title="Analytics"
      icon={BarChart3}
      summary="Retention, engagement and revenue for each experience, read from Roblox and kept as history so you can compare any two releases."
      points={[
        'Read through the Roblox Analytics API with the universe.analytics:read scope, which Roblox currently offers as a beta.',
        'Values Roblox marks as projected or not statistically significant will be labeled as such, never shown as final.',
        'Audit results and releases on the same timeline, so a drop in retention can be traced to a change.',
      ]}
      dependsOn="A Roblox Open Cloud connection for the experience, which is in development."
      today={
        <>
          Nothing here uses invented numbers. Guardian audits are live today:{' '}
          <Link href={href('/experiences')} className="text-fg underline underline-offset-4">
            open an experience
          </Link>
          .
        </>
      }
    />
  );
}
