'use client';

import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { RequestId } from '@/components/ui/request-id';
import { resolveHref } from '@/lib/resolve-href';

export interface FormErrorValue {
  description: string;
  action?: { label: string; href: string } | undefined;
  requestId?: string | undefined;
}

/**
 * Inline form failure. Pass `error` (from `friendlyError()`) for the next step and request ID, or
 * a plain `message` when there is only text. Field-level errors belong on the field itself.
 */
export function FormError({
  message,
  error,
}: {
  message?: string | null;
  error?: FormErrorValue | null;
}) {
  const value: FormErrorValue | null = error ?? (message ? { description: message } : null);
  if (!value) {
    return null;
  }
  const href = resolveHref(value.action?.href);
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/[0.06] px-3 py-2 text-sm text-fg"
    >
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p>{value.description}</p>
        {href && value.action ? (
          <Link href={href} className="font-medium underline underline-offset-2">
            {value.action.label}
          </Link>
        ) : null}
        {value.requestId ? <RequestId id={value.requestId} className="block" /> : null}
      </div>
    </div>
  );
}
