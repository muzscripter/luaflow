'use client';

import { Monitor, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/*
 * On a phone, the advanced analytics and management views (funnels, explore, experiments,
 * configs, segments, dashboards...) still work but are built for a wide screen. This says so
 * once, points to Home for the phone-sized overview, and stays hidden from md up.
 */
const ADVANCED = [
  '/dashboards',
  '/explore',
  '/funnels',
  '/distributions',
  '/engagement',
  '/experiments',
  '/configs',
  '/segments',
  '/monetization',
  '/anomalies',
  '/audits',
  '/analytics',
  '/operations',
  '/admin',
];
const KEY = 'shiplua:desktop-hint-dismissed';

export function DesktopHint() {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(KEY) === '1');
    } catch {
      setDismissed(false);
    }
  }, []);
  const advanced = ADVANCED.some((segment) => pathname.includes(segment));
  if (!advanced || dismissed) return null;
  return (
    <div className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2 text-xs text-fg-2 md:hidden">
      <Monitor className="size-3.5 shrink-0 text-fg-3" aria-hidden />
      <span className="flex-1">
        This view is made for a larger screen. Key numbers and alerts fit on{' '}
        <Link
          href={pathname.split('/').slice(0, 3).join('/')}
          className="text-fg underline underline-offset-4"
        >
          Home
        </Link>
        .
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Dismiss"
        className="size-6 text-fg-3"
        onClick={() => {
          setDismissed(true);
          try {
            sessionStorage.setItem(KEY, '1');
          } catch {
            // Hidden for this view only.
          }
        }}
      >
        <X className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}
