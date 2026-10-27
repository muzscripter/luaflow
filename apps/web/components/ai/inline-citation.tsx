import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * A small numbered source marker that shows where a claim came from on hover or keyboard focus,
 * and opens the record when it has one. After the Inline Citation pattern in Vercel's AI
 * Elements (https://elements.ai-sdk.dev, Apache-2.0), rebuilt with CSS only so it works without
 * a popover library.
 */
export function InlineCitation({
  index,
  kind,
  label,
  href,
  className,
}: {
  index: number;
  kind: ReactNode;
  label: string;
  /** Where the record lives. Without one the marker only explains itself. */
  href?: string;
  className?: string;
}) {
  const marker =
    'inline-flex h-4 min-w-4 items-center justify-center rounded-sm bg-surface-3 px-1 font-mono text-[10px] leading-none text-fg-2 no-underline hairline transition-colors hover:bg-brand/25 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
  return (
    <span className={cn('group/cite relative inline-flex align-baseline', className)}>
      {href ? (
        <Link href={href} aria-label={`Source ${index}: ${label}`} className={marker}>
          {index}
        </Link>
      ) : (
        <button type="button" aria-label={`Source ${index}: ${label}`} className={marker}>
          {index}
        </button>
      )}
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-1.5 w-max max-w-64 -translate-x-1/2 translate-y-1 rounded-md bg-surface-3 px-2.5 py-1.5 text-xs opacity-0 shadow-panel hairline transition-[opacity,transform] duration-150 group-focus-within/cite:visible group-focus-within/cite:translate-y-0 group-focus-within/cite:opacity-100 group-hover/cite:visible group-hover/cite:translate-y-0 group-hover/cite:opacity-100"
      >
        <span className="block text-2xs text-fg-3">{kind}</span>
        <span className="block text-fg">{label}</span>
      </span>
    </span>
  );
}
