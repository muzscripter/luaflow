'use client';

import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Quick prompts as a row of pills, after the Suggestion pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on ShipLua's own tokens with no extra
 * dependencies. The row scrolls sideways on narrow screens instead of wrapping into a wall.
 */
export function Suggestions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        '-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Suggestion({
  icon: Icon,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-bg-subtle px-3 text-xs whitespace-nowrap text-fg-2 hairline transition-colors',
        'hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {Icon ? <Icon aria-hidden className="size-3.5 text-fg-3" /> : null}
      {children}
    </button>
  );
}
