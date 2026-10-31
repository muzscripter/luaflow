import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Soft fills from the theme, picked by id so an Agent keeps its colour everywhere. */
const FILLS = [
  'bg-chart-2 text-white',
  'bg-ok/85 text-bg',
  'bg-warn/85 text-bg',
  'bg-sev-low text-white',
  'bg-chart-3 text-bg',
  'bg-chart-1 text-bg',
] as const;

function fillFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return FILLS[hash % FILLS.length]!;
}

const SIZES = {
  sm: 'size-6 rounded-md text-[11px]',
  md: 'size-8 rounded-lg text-xs',
  lg: 'size-12 rounded-xl text-base',
} as const;

/** A coloured letter square; paused Agents are grey. The primary coordinator carries a star. */
export function AgentAvatar({
  id,
  name,
  size = 'md',
  paused = false,
  primary = false,
  className,
}: {
  id: string;
  name: string;
  size?: keyof typeof SIZES;
  paused?: boolean;
  primary?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <span
        aria-hidden
        className={cn(
          'inline-flex items-center justify-center font-semibold',
          SIZES[size],
          paused ? 'bg-surface-3 text-fg-3 hairline' : fillFor(id),
        )}
      >
        {name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      {primary ? (
        <span className="absolute -right-1 -bottom-1 inline-flex size-4 items-center justify-center rounded-[5px] bg-fg text-bg">
          <Star aria-hidden className="size-2.5 fill-current" />
          <span className="sr-only">Primary coordinator</span>
        </span>
      ) : null}
    </span>
  );
}
