import type { ReactNode } from 'react';
import { LogoMark } from '@/components/brand';
import { cn } from '@/lib/cn';

/*
 * One turn of a conversation: the member's ask on the right, the assistant's reply full width.
 * After the Conversation and Message patterns in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens.
 */
export function Message({
  from,
  children,
  mark = false,
  className,
}: {
  from: 'user' | 'assistant';
  children: ReactNode;
  /** Show shipLua's mark beside an assistant reply, in a conversation. */
  mark?: boolean;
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
  if (mark) {
    return (
      <div className={cn('flex min-w-0 gap-0 sm:gap-3', className)}>
        <LogoMark className="mt-0.5 hidden size-5 shrink-0 opacity-90 sm:block" />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    );
  }
  return <div className={cn('min-w-0', className)}>{children}</div>;
}
