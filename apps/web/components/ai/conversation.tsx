'use client';

import { ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * The scrolling column of a conversation. It follows new content while the reader is at the
 * bottom and stops following once they scroll up, with a button to jump back down. After the
 * Conversation pattern in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), without
 * its stick-to-bottom dependency.
 */
export function ConversationScroller({
  children,
  /** Changes whenever new content arrives, e.g. a message count plus a step count. */
  follow,
  className,
}: {
  children: ReactNode;
  follow: unknown;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    const el = box.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
    // Only new content pulls the view down, not the reader scrolling back, so atBottom is read
    // here but is not a dependency.
  }, [follow]);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        aria-live="polite"
        onScroll={(event) => {
          const el = event.currentTarget;
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
        }}
        className={cn('scrollbar-thin h-full overflow-y-auto', className)}
      >
        {children}
      </div>
      {atBottom ? null : (
        <button
          type="button"
          onClick={() => {
            const el = box.current;
            el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
          }}
          className="absolute bottom-3 left-1/2 inline-flex h-7 -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-2xs text-fg-2 shadow-pop hover:text-fg"
        >
          <ArrowDown aria-hidden className="size-3" />
          Latest
        </button>
      )}
    </div>
  );
}
