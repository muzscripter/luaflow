'use client';

import Link from 'next/link';
import { Tooltip } from 'radix-ui';
import { cn } from '@/lib/cn';

/*
 * A small numbered source marker that shows where a claim came from on hover or keyboard focus,
 * and opens the record when it has one. After the Inline Citation pattern in Vercel's AI
 * Elements (https://elements.ai-sdk.dev, Apache-2.0), using a portal so the scrolling
 * conversation cannot clip the tooltip.
 */
export function InlineCitation({
  index,
  kind,
  label,
  href,
  expanded = false,
  className,
}: {
  index: number;
  kind: string;
  label: string;
  /** Where the record lives. Without one the marker only explains itself. */
  href?: string;
  expanded?: boolean;
  className?: string;
}) {
  const description = `${kind}: ${label}`;
  const marker = cn(
    'inline-flex min-w-0 items-center rounded-sm text-fg-2 no-underline transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
    expanded
      ? 'max-w-full gap-1 text-left text-2xs hover:underline'
      : 'h-4 min-w-4 justify-center bg-surface-3 px-1 font-mono text-[10px] leading-none hairline hover:bg-brand/25',
  );
  const body = expanded ? (
    <>
      <span className="shrink-0 font-mono text-fg-4">{index}</span>
      <span className="truncate">{description}</span>
    </>
  ) : (
    index
  );
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          {href ? (
            <Link
              href={href}
              aria-label={`Source ${index}: ${description}`}
              className={cn(marker, className)}
            >
              {body}
            </Link>
          ) : (
            <button
              type="button"
              aria-label={`Source ${index}: ${description}`}
              className={cn(marker, className)}
            >
              {body}
            </button>
          )}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            align={expanded ? 'start' : 'center'}
            sideOffset={6}
            collisionPadding={8}
            className="z-50 max-w-[min(16rem,var(--radix-tooltip-content-available-width))] rounded-md bg-surface-3 px-2.5 py-1.5 text-xs break-words whitespace-normal shadow-panel hairline"
          >
            <span className="block text-2xs text-fg-3">{kind}</span>
            <span className="block text-fg">{label}</span>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
