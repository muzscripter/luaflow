'use client';

import { HelpCircle } from 'lucide-react';
import Link from 'next/link';
import { Tooltip } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tip =
  'z-50 max-w-64 rounded-lg bg-tip px-3 py-2 text-xs leading-[1.125rem] text-tip-fg/80 shadow-pop data-[state=delayed-open]:animate-fade-up';

/**
 * A small token-styled tooltip. The trigger is the child element as-is, so keep the same text
 * available to screen readers by other means (sr-only text or a label) when the child is not
 * focusable.
 */
export function Hint({
  content,
  children,
  side = 'top',
}: {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}) {
  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side={side} sideOffset={6} className={tip}>
            {content}
            <Tooltip.Arrow width={10} height={5} className="fill-tip" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/**
 * A help-circle button that explains the thing beside it, after the Untitled UI tooltip with a
 * title and supporting text. The button is focusable and labelled, so keyboard and screen reader
 * users reach the same explanation.
 */
export function InfoTip({
  title,
  children,
  side = 'top',
  className,
}: {
  title?: string;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
}) {
  return (
    <Hint
      side={side}
      content={
        <>
          {title ? <span className="mb-1 block font-semibold text-tip-fg">{title}</span> : null}
          {children}
        </>
      }
    >
      <button
        type="button"
        aria-label={title ? `About ${title.toLowerCase()}` : 'More information'}
        className={cn(
          'inline-flex size-4 shrink-0 items-center justify-center rounded-full text-fg-4 transition-colors hover:text-fg-2 focus-visible:text-fg-2 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none',
          className,
        )}
      >
        <HelpCircle aria-hidden className="size-3.5" />
      </button>
    </Hint>
  );
}

/** A docs link for in-app help. A normal link, so it stays clickable and in the tab order. */
export function LearnMore({ href, className }: { href: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'font-medium text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg',
        className,
      )}
    >
      Learn more
    </Link>
  );
}
