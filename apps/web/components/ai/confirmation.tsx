import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * A request from an AI tool that waits for a person: who is asking, what they want, and the two
 * choices. After the Confirmation pattern in Vercel's AI Elements (https://elements.ai-sdk.dev,
 * Apache-2.0), rebuilt on our tokens. The decision itself always goes through the server, which
 * checks the member's role; this is only the card.
 */
export function Confirmation({
  requester,
  title,
  children,
  actions,
  className,
}: {
  requester: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-md bg-bg-subtle p-3 hairline',
        'shadow-[inset_2px_0_0_0_var(--color-accent,#93a4f4)]',
        className,
      )}
    >
      <p className="text-2xs text-fg-3">{requester}</p>
      <p className="mt-1 text-sm text-fg">{title}</p>
      {children ? <div className="mt-1">{children}</div> : null}
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
