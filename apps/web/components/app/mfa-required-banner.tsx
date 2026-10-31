'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { useMe } from '@/lib/queries';

/**
 * Owners and admins must keep two-step sign-in on. Shows until /auth/me reports mfaEnabled.
 * Settings → Account is always reachable so they can enroll.
 */
export function MfaRequiredBanner() {
  const me = useMe();
  const { href, role } = useOrg();
  const pathname = usePathname();
  const privileged = role === 'OWNER' || role === 'ADMIN';
  const needsMfa =
    Boolean(me.data?.privilegedMfaRequired ?? privileged) && me.data?.mfaEnabled === false;
  if (!needsMfa) {
    return null;
  }
  const onSettings = pathname.includes('/settings');
  return (
    <div className="mfa-banner flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-status-warn/20 bg-status-warn/[0.06] px-4 py-2 text-xs sm:px-6 lg:px-8">
      <ShieldAlert className="size-3.5 shrink-0 text-status-warn" aria-hidden />
      <span className="text-fg-2">
        Two-step sign-in is required for workspace owners and admins before you can change this
        studio.
      </span>
      {onSettings ? null : (
        <Link
          href={`${href('/settings')}#two-step`}
          className="text-fg underline underline-offset-4 hover:text-fg-2"
        >
          Set it up in Settings
        </Link>
      )}
    </div>
  );
}
