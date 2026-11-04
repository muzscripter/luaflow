'use client';

import { RotateCw, Wrench } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { FriendlyError } from '@/lib/api-errors';
import { resolveHref } from '@/lib/resolve-href';

/**
 * The buttons under an error: "Fix it" when shipLua knows the fix (reconnect, install, upgrade,
 * sign in), and "Try again" whenever the request can simply be repeated.
 */
export function FixItActions({
  error,
  onRetry,
}: {
  error: FriendlyError;
  onRetry?: (() => void) | undefined;
}) {
  const href = resolveHref(error.action?.href);
  if (!href && !onRetry) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {href && error.action ? (
        <Button asChild size="sm" variant="primary">
          <Link href={href}>
            <Wrench aria-hidden />
            Fix it: {error.action.label}
          </Link>
        </Button>
      ) : null}
      {onRetry ? (
        <Button size="sm" variant={href ? 'secondary' : 'primary'} onClick={onRetry}>
          <RotateCw aria-hidden />
          Try again
        </Button>
      ) : null}
    </div>
  );
}
