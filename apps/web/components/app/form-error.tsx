import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

export function FormError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/[0.06] px-3 py-2 text-sm text-fg"
    >
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />
      <span>
        {message}
        {/upgrade/i.test(message) ? (
          <>
            {' '}
            <Link href="/pricing" className="font-medium underline underline-offset-4">
              Upgrade
            </Link>
          </>
        ) : null}
      </span>
    </p>
  );
}
