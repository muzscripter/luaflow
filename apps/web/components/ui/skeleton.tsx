import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/**
 * A quiet placeholder block, hidden from assistive tech. Wrap a group of them in `LoadingRegion`
 * (`@/components/states`) so the section announces loading once. Pass `lines` for a stack of
 * text-height bars.
 */
export function Skeleton({
  className,
  lines,
  style,
}: {
  className?: string;
  lines?: number;
  style?: CSSProperties;
}) {
  if (lines && lines > 1) {
    return (
      <div aria-hidden className={cn('flex flex-col gap-2', className)} style={style}>
        {Array.from({ length: lines }, (_, i) => (
          <div
            key={i}
            className={cn(
              'h-3 animate-pulse rounded-sm bg-surface-3/70',
              i === lines - 1 ? 'w-2/3' : 'w-full',
            )}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-md bg-surface-3/70', className)}
      style={style}
    />
  );
}
