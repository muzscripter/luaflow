'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { pendingBetaCode } from '@/components/auth/beta-code-field';

export function PendingBetaNotice() {
  const { href, can } = useOrg();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setPending(Boolean(pendingBetaCode()));
  }, [pathname]);
  if (!pending || pathname.endsWith('/billing') || !can('billing.manage')) return null;
  return (
    <div className="border-b border-line bg-surface px-4 py-2 text-sm text-fg-2">
      Have a beta code from signup?{' '}
      <Link className="text-accent hover:underline" href={href('/settings?tab=billing#redeem')}>
        Redeem it in Billing →
      </Link>
    </div>
  );
}
