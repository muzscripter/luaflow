import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * One turn of a conversation: the member's ask on the right, the assistant's reply full width.
 * After the Conversation and Message patterns in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens.
 */
export function Message({
  from,
  children,
  className,
}: {
  from: 'user' | 'assistant';
  children: ReactNode;
  className?: string;
}) {
  if (from === 'user') {
    return (
      <div className={cn('flex justify-end', className)}>
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-surface-3 px-3.5 py-2 text-sm text-fg hairline">
          {children}
        </div>
      </div>
    );
  }
  return <div className={cn('min-w-0', className)}>{children}</div>;
}
